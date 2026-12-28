import fs from "node:fs";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { assertGameBinding } from "./game-paths.ts";
import {
  buildNeoFormArtifacts,
  stageGradleLibraries,
} from "./launcher-game.ts";
import { inputSha256, readBuildIdentity, runGradle } from "./mod-build.ts";
import type { developmentPaths } from "./runtime-java.ts";
import type { RuntimeReport } from "./runtime-report.ts";
import { digest, safe } from "./runtime-files.ts";
import { readRuntimeTargets } from "./runtime-pins.ts";
import {
  processDiagnostic,
  RuntimeIssue,
  runtimeFileIssue,
} from "./runtime-diagnostics.ts";

type Paths = Awaited<ReturnType<typeof developmentPaths>>;
const template = join(
  import.meta.dirname,
  "../../tools/client-check/world-check",
);
const classpath = "build/compile-classpath.txt";
const prepareArgs = ["--no-build-cache", "jar", "recordCompileClasspath"];

export function buildModulesMissing(gradleHome: string) {
  const { neoforge, modDevGradle } = readRuntimeTargets();
  const cache = join(gradleHome, "caches/modules-2/files-2.1");
  const missing: string[] = [];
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
    version: 5,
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
          join(import.meta.dirname, "./launcher-game.init.gradle"),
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
  for (const file of buildNeoFormArtifacts(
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
  helper: string;
};

function preparationPath(cwd: string, paths: Paths) {
  const workspace = createHash("sha256")
    .update(fs.realpathSync.native(cwd))
    .digest("hex");
  return join(paths.buildRoot, "client-prepared-" + workspace + ".json");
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

export function preparedHelper(paths: Paths, sha: string) {
  if (!/^[a-f0-9]{64}$/.test(sha)) throw Error("INVALID_HELPER_HASH");
  return join(paths.buildRoot, "probe-" + sha + ".jar");
}

async function helperReady(paths: Paths, sha?: string, signal?: AbortSignal) {
  if (!sha || !/^[a-f0-9]{64}$/.test(sha)) return false;
  const file = preparedHelper(paths, sha);
  return safe(file)?.isFile() && (await digest(file, "sha256", signal)) === sha;
}

export async function checkedBuild(
  cwd: string,
  paths: Paths,
  signal?: AbortSignal,
) {
  const record = readPreparation(cwd, paths);
  const missing = await buildReadinessMissing(cwd, paths, signal, record);
  if (missing.length || !record?.helper)
    throw Error("BUILD_MISSING: " + missing.join(", "));
  const key = createHash("sha256")
    .update(JSON.stringify(record))
    .update(fs.readFileSync(join(paths.javaHome, "release")))
    .digest("hex");
  return {
    key,
    helper: record.helper,
    classpath: record.dependencies!.map(({ path }) =>
      join(paths.gradleHome, path),
    ),
  };
}

export async function buildReadinessMissing(
  cwd: string,
  paths: Paths,
  signal?: AbortSignal,
  preparation = readPreparation(cwd, paths),
) {
  const missing = buildModulesMissing(paths.gradleHome);
  if (
    !preparation ||
    !isDeepStrictEqual(preparation.identity, preparationIdentity(paths)) ||
    !(await helperReady(paths, preparation.helper, signal)) ||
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
    missing.push("Client build preparation");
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
    const matched =
      /^Found locally available resource with matching checksum: \[(https?:\/\/[^,]+), (.+)\]$/.exec(
        line,
      );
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
  if (
    stdout.length >= 1048576 ||
    stderr.length >= 1048576 ||
    (!local.size && !remote.size)
  ) {
    report.record("Gradle-managed dependencies", "unknown");
  } else {
    if (local.size)
      report.record(
        "Gradle dependencies",
        "local",
        new Set(local.values()).size,
      );
    if (remote.size)
      report.record("Gradle dependencies and metadata", "download");
  }
  for (const match of log.matchAll(
    /^\s*DL\s+https:\/\/\S+\/(server\.jar|client\.txt|binarypatcher-[^/\s]+\.jar)\s*$/gm,
  )) {
    report.record(
      match[1] === "server.jar"
        ? "Minecraft server JAR"
        : match[1] === "client.txt"
          ? "Client mappings"
          : "Binary patcher",
      "download",
    );
  }
}

export async function prepareBuild(
  cwd: string,
  paths: Paths,
  signal?: AbortSignal,
  report?: RuntimeReport,
) {
  signal?.throwIfAborted();
  if (!(await buildReadinessMissing(cwd, paths, signal)).length) {
    report?.record("Client build development environment", "cache");
    return;
  }
  assertGameBinding(cwd, paths.binding);
  const identity = preparationIdentity(paths);
  fs.mkdirSync(paths.buildRoot, { recursive: true });
  const project = fs.mkdtempSync(join(paths.buildRoot, "prepare-"));
  const incomplete = (missing: string) =>
    new RuntimeIssue(
      "RUNTIME_INCOMPLETE",
      "Client build",
      "Missing or invalid after preparation: " + missing + ".",
      "Inspect the named Client build dependency before retrying.",
    );
  let helper: string;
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
      { PI_CHECK_BUILD: join(project, "build") },
      report,
    ).catch((error: unknown) => {
      signal?.throwIfAborted();
      const issue = runtimeFileIssue(error, "Client build Gradle cache");
      if (issue) throw issue;
      if (error instanceof Error && error.message === "Process timeout")
        throw new RuntimeIssue(
          "BUILD_PREPARATION_FAILED",
          "Client build",
          "Gradle timed out while preparing the client test helper.",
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
        "BUILD_PREPARATION_FAILED",
        "Client build",
        diagnostic,
        next,
      );
    }
    if (!safe(join(project, classpath))?.isFile())
      throw incomplete("Client compile classpath");
    const entries = fs
      .readFileSync(join(project, classpath), "utf8")
      .split(/\r?\n/)
      .filter(Boolean);
    // ModDevGradle puts the mapped game JAR in the disposable project.
    // Preserve javac's search order and keep that JAR beside the Gradle cache.
    const cached = new Set<string>();
    for (const entry of entries) {
      const relativePath = relative(paths.gradleHome, entry);
      if (inGradleHome(relativePath)) {
        cached.add(relativePath);
        continue;
      }
      if (!inGradleHome(relative(project, entry)) || !safe(entry)?.isFile())
        throw incomplete("Client compile classpath");
      const sha = await digest(entry, "sha256", signal);
      const file = join(paths.gradleHome, "caches", "pi-client", sha + ".jar");
      if (
        !safe(file)?.isFile() ||
        (await digest(file, "sha256", signal)) !== sha
      ) {
        fs.mkdirSync(dirname(file), { recursive: true });
        const tmp = file + "." + randomUUID();
        try {
          fs.copyFileSync(entry, tmp, fs.constants.COPYFILE_EXCL);
          fs.renameSync(tmp, file);
        } finally {
          fs.rmSync(tmp, { force: true });
        }
      }
      cached.add(relative(paths.gradleHome, file));
    }
    neoFormFiles = await neoFormEvidence(paths, signal);
    if (!neoFormFiles) {
      const missing = buildNeoFormArtifacts(
        paths.launcherGame,
        paths.gradleHome,
      )
        .filter(
          (file) =>
            !cacheFile(paths.gradleHome, relative(paths.gradleHome, file)),
        )
        .map((file) => basename(file));
      throw incomplete(missing.join(", ") || "Client build NeoForm cache");
    }
    for (const { path } of neoFormFiles) cached.delete(path);
    if (!cached.size)
      throw incomplete("Client build dependencies in the Gradle cache");
    dependencies = [...cached].map((path) => {
      const file = dependencyFile(paths.gradleHome, path);
      if (!file) throw incomplete(basename(path));
      return file;
    });
    const jar = join(project, "build/libs/probe.jar");
    if (!safe(jar)?.isFile()) throw incomplete("Test helper JAR");
    helper = await digest(jar, "sha256", signal);
    const output = preparedHelper(paths, helper);
    if (!(await helperReady(paths, helper, signal))) {
      const stage = output + "." + randomUUID();
      try {
        fs.copyFileSync(jar, stage, fs.constants.COPYFILE_EXCL);
        fs.renameSync(stage, output);
      } finally {
        fs.rmSync(stage, { force: true });
      }
    }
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
        helper,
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
