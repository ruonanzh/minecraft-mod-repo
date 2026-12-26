import fs from "node:fs";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { assertGameBinding } from "../../.pi/lib/game-paths.ts";
import {
  gameTestNeoFormArtifacts,
  stageGradleLibraries,
} from "../../.pi/lib/launcher-game.ts";
import {
  inputSha256,
  readBuildIdentity,
  runGradle,
} from "../../.pi/lib/mod-build.ts";
import type { developmentPaths } from "../../.pi/lib/runtime-java.ts";
import type { RuntimeReport } from "../../.pi/lib/runtime-report.ts";
import { digest, safe } from "../../.pi/lib/runtime-files.ts";
import { readRuntimeTargets } from "../../.pi/lib/runtime-pins.ts";
import {
  processDiagnostic,
  RuntimeIssue,
  runtimeFileIssue,
} from "../../.pi/lib/runtime-diagnostics.ts";

type Paths = Awaited<ReturnType<typeof developmentPaths>>;
const template = join(import.meta.dirname, "project");
const classpath = "build/moddev/gameTestServerLegacyClasspath.txt";
const prepareArgs = [
  "--no-build-cache",
  "classes",
  "writeGameTestServerLegacyClasspath",
  "prepareGameTestServerRun",
];

// Gradle's module cache uses SHA-1 directories. Verify bytes against independent SHA-256 pins.
const epoll = [
  [
    "4f65a9002fb4f9f9714b841df6b357a15f47160",
    ".pom",
    "aca078176e58c0b3ac3258da081e6f9a9866028ceb62cfbb364f2510ac642283",
  ],
  [
    "54188f271e388e7f313aea995e82f58ce2cdb809",
    "-linux-x86_64.jar",
    "1e83fc9f82e5415cdbb688c6a5c6bbbd7d198e9fdd6fdf64b3dc5d54dd1acfd0",
  ],
  [
    "5514744c588190ffda076b35a9b8c9f24946a960",
    "-linux-aarch_64.jar",
    "93b5fe8f3829dcb5e033d8d40d59159366ff4cf8266c903bbd6a4aeed9e59bac",
  ],
];
export function gameTestMissing(gradleHome: string) {
  const { neoforge, modDevGradle } = readRuntimeTargets();
  const cache = join(gradleHome, "caches/modules-2/files-2.1");
  const missing: string[] = [];
  for (const [key, suffix, sha] of epoll) {
    const name = "netty-transport-native-epoll-4.1.97.Final" + suffix;
    const file = join(
      cache,
      "io.netty/netty-transport-native-epoll/4.1.97.Final",
      key,
      name,
    );
    if (
      !safe(file)?.isFile() ||
      createHash("sha256").update(fs.readFileSync(file)).digest("hex") !== sha
    )
      missing.push(name);
  }
  for (const [dir, name] of [
    [`net.neoforged/neoforge/${neoforge}`, `neoforge-${neoforge}-userdev.jar`],
    [
      `net.neoforged/moddev-gradle/${modDevGradle}`,
      `moddev-gradle-${modDevGradle}.jar`,
    ],
  ]) {
    const root = join(cache, dir);
    if (
      !safe(root)?.isDirectory() ||
      !fs.readdirSync(root).some((key) => safe(join(root, key, name))?.isFile())
    )
      missing.push(name);
  }
  return missing;
}

function preparationIdentity(paths: Paths) {
  const { binding, gradleHome, javaHome, launcherGame } = paths;
  const { toolchainSha256 } = readBuildIdentity();
  return {
    version: 3,
    binding,
    gradleHome,
    javaHome,
    launcherFiles: [
      launcherGame.versionSha1,
      launcherGame.clientSha1,
      launcherGame.assetIndexSha1,
    ],
    launcherInitSha256: createHash("sha256")
      .update(
        fs.readFileSync(
          join(import.meta.dirname, "../../.pi/lib/launcher-game.init.gradle"),
        ),
      )
      .digest("hex"),
    projectSha256: inputSha256(template),
    toolchainSha256,
    prepareArgs,
  };
}

function inGradleHome(path: string) {
  return (
    !!path && !isAbsolute(path) && path !== ".." && !path.startsWith(".." + sep)
  );
}

function cacheFile(home: string, path: string) {
  const file = resolve(home, path);
  const normalized = relative(home, file);
  if (!inGradleHome(normalized) || normalized !== path) return;
  try {
    const stat = safe(file);
    if (stat?.isFile() && stat.size) return stat;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOTDIR") throw error;
  }
}

function dependencyFile(home: string, path: string) {
  const stat = cacheFile(home, path);
  if (!stat) return;
  return {
    path,
    size: stat.size,
    mtimeMs: stat.mtimeMs,
    ctimeMs: stat.ctimeMs,
  };
}

async function neoFormEvidence(paths: Paths, signal?: AbortSignal) {
  const evidence = [];
  for (const file of gameTestNeoFormArtifacts(
    paths.launcherGame,
    paths.gradleHome,
  )) {
    const path = relative(paths.gradleHome, file);
    const stat = cacheFile(paths.gradleHome, path);
    if (!stat) return;
    // NeoForm can reuse an input without changing its contents or mtime. On
    // NTFS its ctime can still change, including for hard-linked cache files.
    evidence.push({
      path,
      size: stat.size,
      sha256: await digest(file, "sha256", signal),
    });
  }
  return evidence;
}

function moduleMetadata(gradleHome: string) {
  const modules = join(gradleHome, "caches/modules-2");
  return fs
    .readdirSync(modules)
    .filter((name) => /^metadata-[\d.]+$/.test(name))
    .flatMap((name) =>
      ["module-artifact.bin", "module-metadata.bin"].map((file) =>
        relative(gradleHome, join(modules, name, file)),
      ),
    )
    .filter((path) => cacheFile(gradleHome, path));
}

type DependencyFile = NonNullable<ReturnType<typeof dependencyFile>>;
type Preparation = {
  identity: ReturnType<typeof preparationIdentity>;
  dependencies: DependencyFile[];
  neoFormFiles: NonNullable<Awaited<ReturnType<typeof neoFormEvidence>>>;
  metadata: string[];
};

function preparationPath(cwd: string, paths: Paths) {
  const workspace = createHash("sha256")
    .update(fs.realpathSync.native(cwd))
    .digest("hex");
  return join(paths.buildRoot, "gametest-prepared-" + workspace + ".json");
}

function readPreparation(
  cwd: string,
  paths: Paths,
): Partial<Preparation> | undefined {
  const file = preparationPath(cwd, paths);
  if (!safe(file)?.isFile()) return;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    if (
      error instanceof SyntaxError ||
      (error as NodeJS.ErrnoException).code === "ENOENT"
    )
      return;
    throw error;
  }
}

export async function gameTestReadinessMissing(
  cwd: string,
  paths: Paths,
  signal?: AbortSignal,
) {
  const missing = gameTestMissing(paths.gradleHome);
  const preparation = readPreparation(cwd, paths);
  if (
    !preparation ||
    !isDeepStrictEqual(preparation.identity, preparationIdentity(paths)) ||
    !Array.isArray(preparation.dependencies) ||
    !preparation.dependencies.length ||
    !preparation.dependencies.every(
      (file) =>
        typeof file?.path === "string" &&
        isDeepStrictEqual(file, dependencyFile(paths.gradleHome, file.path)),
    ) ||
    !Array.isArray(preparation.metadata) ||
    !preparation.metadata.length ||
    !preparation.metadata.every(
      (file) => typeof file === "string" && cacheFile(paths.gradleHome, file),
    ) ||
    !Array.isArray(preparation.neoFormFiles) ||
    !isDeepStrictEqual(
      preparation.neoFormFiles,
      await neoFormEvidence(paths, signal),
    )
  )
    missing.push("GameTest preparation");
  return missing;
}

// Read only the fixed preparation project's output. Never return raw Gradle
// messages, absolute paths or repository URLs to the model.
function reportGradle(report: RuntimeReport, stdout: string, stderr: string) {
  const local = new Map<string, string>();
  const remote = new Set<string>();
  const log = (stdout + "\n" + stderr).replace(/\x1b\[[0-9;]*m/g, "");
  for (const line of log.split(/\r?\n/)) {
    // Count verified inputs from the temporary Maven directory. Gradle may
    // subsequently match the same file in its own cache for a different URL.
    const matched = /^Found locally available resource with matching checksum: \[(https?:\/\/[^,]+), (.+)\]$/.exec(line);
    if (matched) {
      const file = matched[2].replaceAll("\\", "/");
      if (file.includes("/.maven/") && /\.(?:jar|zip)$/.test(file))
        local.set(matched[1], file);
    }
    const fetching = /^Downloading (https?:\/\/\S+) to /.exec(line);
    if (fetching) remote.add(fetching[1]);
  }
  for (const url of remote) local.delete(url);
  // runProcess retains a bounded tail. Avoid presenting partial counts as totals.
  if (stdout.length >= 1048576 || stderr.length >= 1048576 || (!local.size && !remote.size)) {
    report.record("Gradle-managed dependencies", "unknown");
  } else {
    if (local.size) report.record("Gradle dependencies", "local", new Set(local.values()).size);
    if (remote.size) report.record("Gradle dependencies and metadata", "download");
  }
  for (const match of log.matchAll(/^\s*DL\s+https:\/\/\S+\/(server\.jar|client\.txt|binarypatcher-[^/\s]+\.jar)\s*$/gm)) {
    report.record(match[1] === "server.jar" ? "Minecraft server JAR"
      : match[1] === "client.txt" ? "Client mappings" : "Binary patcher", "download");
  }
}

export async function prepareGameTest(
  cwd: string,
  paths: Paths,
  signal?: AbortSignal,
  report?: RuntimeReport,
) {
  signal?.throwIfAborted();
  if (!(await gameTestReadinessMissing(cwd, paths, signal)).length) {
    report?.record("GameTest development environment", "cache");
    return;
  }
  assertGameBinding(cwd, paths.binding);
  const identity = preparationIdentity(paths);
  fs.mkdirSync(paths.buildRoot, { recursive: true });
  const project = fs.mkdtempSync(join(paths.buildRoot, "prepare-"));
  const incomplete = (missing: string) =>
    new RuntimeIssue(
      "RUNTIME_INCOMPLETE",
      "GameTest",
      "Missing or invalid after preparation: " + missing + ".",
      "Inspect the named GameTest dependency before retrying.",
    );
  let dependencies: DependencyFile[];
  let neoFormFiles: Awaited<ReturnType<typeof neoFormEvidence>>;
  try {
    fs.cpSync(template, project, { recursive: true });
    // A restored Gradle task output can mask missing NeoForm inputs.
    const tasks = prepareArgs.filter((arg) => !arg.startsWith("--"));
    const local = await stageGradleLibraries(
      paths.launcherGame,
      paths.bootstrap,
      join(project, ".maven"),
      signal,
    );
    const result = await runGradle(
      paths,
      project,
      [...local, ...(report ? ["--info"] : []), ...prepareArgs],
      signal,
      undefined,
      report,
    ).catch((error: unknown) => {
      signal?.throwIfAborted();
      const issue = runtimeFileIssue(error, "GameTest Gradle cache");
      if (issue) throw issue;
      if (error instanceof Error && error.message === "Process timeout")
        throw new RuntimeIssue(
          "GAMETEST_PREPARATION_FAILED",
          "GameTest",
          "Gradle timed out while preparing prepareGameTestServerRun.",
          "Check Gradle and dependency repository access before retrying.",
          error,
        );
      throw error;
    });
    if (result.code !== 0) {
      const { diagnostic, next } = processDiagnostic(
        result.stderr + "\n" + result.stdout,
        result.code,
        tasks,
      );
      throw new RuntimeIssue(
        "GAMETEST_PREPARATION_FAILED",
        "GameTest",
        diagnostic,
        next,
      );
    }
    if (!safe(join(project, classpath))?.isFile())
      throw incomplete("GameTest server classpath");
    const entries = fs
      .readFileSync(join(project, classpath), "utf8")
      .split(/\r?\n/)
      .filter(Boolean);
    const cached = new Set(
      entries
        .map((entry) => relative(paths.gradleHome, entry))
        .filter(inGradleHome),
    );
    neoFormFiles = await neoFormEvidence(paths, signal);
    if (!neoFormFiles) {
      const missing = gameTestNeoFormArtifacts(
        paths.launcherGame,
        paths.gradleHome,
      )
        .filter(
          (file) =>
            !cacheFile(paths.gradleHome, relative(paths.gradleHome, file)),
        )
        .map((file) => basename(file));
      throw incomplete(missing.join(", ") || "GameTest NeoForm cache");
    }
    for (const { path } of neoFormFiles) cached.delete(path);
    if (!cached.size)
      throw incomplete("GameTest dependencies in the Gradle cache");
    dependencies = [...cached].sort().map((path) => {
      const file = dependencyFile(paths.gradleHome, path);
      if (!file) throw incomplete(basename(path));
      return file;
    });
    if (report) reportGradle(report, result.stdout, result.stderr);
  } finally {
    fs.rmSync(project, { recursive: true, force: true, maxRetries: 3 });
  }
  signal?.throwIfAborted();
  assertGameBinding(cwd, paths.binding);
  const metadata = moduleMetadata(paths.gradleHome);
  if (!metadata.length) throw incomplete("Gradle module metadata");
  const file = preparationPath(cwd, paths);
  const temporary = file + "." + randomUUID() + ".partial";
  safe(file);
  try {
    fs.writeFileSync(
      temporary,
      JSON.stringify({
        identity,
        dependencies,
        neoFormFiles,
        metadata,
      } satisfies Preparation),
      { flag: "wx" },
    );
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}
