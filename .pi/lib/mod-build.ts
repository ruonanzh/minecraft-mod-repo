// Project isolation follows AOTA and STS2 tools/headless-test. Build settings follow the 1.21.1 pilot.
import fs from "node:fs";
import { join, dirname, resolve, delimiter } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { developmentPaths } from "./runtime.ts";
import type { RuntimeReport } from "./runtime-report.ts";
import { safe } from "./runtime-files.ts";
import { loadRuntimeLock } from "./runtime-pins.ts";
import { runProcess } from "./proc.ts";
import { checkResources } from "./mod-resources.ts";
import { openZip } from "./zip.ts";
import { configureLauncherGradle } from "./launcher-game.ts";
import { parse, stringify } from "../../vendor/smol-toml/index.cjs";

const repo = resolve(import.meta.dirname, "../..");
const hash = (data: string | Buffer) =>
  createHash("sha256").update(data).digest("hex");
export function readBuildIdentity() {
  const { targets, artifacts } = loadRuntimeLock();
  const toolchain = {
    minecraft: targets.minecraft,
    neoforge: targets.neoforge,
    jdk: targets.sdkMajor,
    gradle: targets.gradle,
    modDevGradle: targets.modDevGradle,
    mdkRevision: targets.mdkRevision,
    wrapperJarSha256: artifacts.wrapper.sha256,
    gradleDistributionSha256: artifacts.gradle.sha256,
    mdkSha256: artifacts.mdk.sha256,
  };
  return { toolchain, toolchainSha256: hash(JSON.stringify(toolchain)) };
}
type Paths = Awaited<ReturnType<typeof developmentPaths>>;
export function modDirectory(cwd: string, name: string) {
  if (
    !/^[^<>:"/\\|?*\x00-\x1f]+$/u.test(name) ||
    /[. ]$/.test(name) ||
    /^(con|nul|prn|aux|com\d|lpt\d)(\.|$)/i.test(name)
  )
    throw Error("INVALID_MOD_DIR: Supply one directory name.");
  const root = resolve(cwd, "your_mods", name);
  safe(root);
  return root;
}
function files(root: string, path: string): string[] {
  const full = join(root, path);
  const s = safe(full);
  if (!s) return [];
  if (s.isDirectory())
    return fs
      .readdirSync(full)
      .sort()
      .flatMap((child) => files(root, path + "/" + child));
  if (!s.isFile()) throw Error("INVALID_INPUT: Expected a regular file.");
  return [path];
}
function inputs(root: string) {
  return [
    "src",
    "gradle",
    "build.gradle",
    "settings.gradle",
    "gradle.properties",
    "gradlew",
    "gradlew.bat",
  ].flatMap((path) => files(root, path));
}
export function inputSha256(root: string) {
  return hash(
    JSON.stringify(
      inputs(root).map((file) => [
        file,
        hash(fs.readFileSync(join(root, file))),
      ]),
    ),
  );
}
function create(root: string, file: string, data: string | Buffer) {
  const path = join(root, file);
  safe(path);
  fs.mkdirSync(dirname(path), { recursive: true });
  fs.writeFileSync(path, data, {
    flag: "wx",
    mode: file === "gradlew" ? 0o755 : 0o644,
  });
}
const wrapper = "gradle/wrapper/gradle-wrapper.jar";
const props = "gradle/wrapper/gradle-wrapper.properties";
export function wrapperFiles(p: Paths, local = false) {
  const { wrapper: wrapperPin, gradle } = loadRuntimeLock().artifacts;
  const zip = openZip(p.mdk);
  const jar = zip.read(wrapperPin.entry);
  if (hash(jar) !== wrapperPin.sha256) throw Error("WRAPPER_DIGEST");
  return {
    [wrapper]: jar,
    [props]: Buffer.from(
      "distributionUrl=" +
        (local ? pathToFileURL(p.dist).href : gradle.url) +
        "\ndistributionSha256Sum=" +
        gradle.sha256 +
        "\n",
    ),
  };
}
export const manifest = "META-INF/neoforge.mods.toml";
const sourceManifest = "src/main/resources/" + manifest;
export async function initMod(
  cwd: string,
  name: string,
  template = "blank",
  modId?: string,
  signal?: AbortSignal,
) {
  const root = modDirectory(cwd, name);
  if (!["blank", "hello-pi", "pi-lamp"].includes(template))
    throw Error("INVALID_TEMPLATE");
  const id =
    template === "blank"
      ? (modId ?? name.replaceAll("-", "_"))
      : template.replaceAll("-", "_");
  if ((modId && id !== modId) || !/^[a-z][a-z0-9_]{1,63}$/.test(id))
    throw Error(
      "INVALID_MOD_ID: Use a lowercase mod ID. Keep sample IDs unchanged.",
    );
  for (const f of [
    "src",
    "gradle",
    "build.gradle",
    "settings.gradle",
    "gradle.properties",
    "gradlew",
    "gradlew.bat",
    "build",
    "TEMPLATE_LICENSE.txt",
  ]) {
    if (safe(join(root, f)))
      throw Error("PROJECT_EXISTS: Keep the existing project.");
  }
  const p = await developmentPaths(cwd, signal);
  const { targets, artifacts } = loadRuntimeLock();
  const zip = openZip(p.mdk);
  const prefix = artifacts.wrapper.entry.split("/", 1)[0] + "/";
  const generated: Record<string, string | Buffer> = {
    ...wrapperFiles(p),
    "gradle.properties":
      "org.gradle.java.installations.auto-download=false\norg.gradle.caching=true\norg.gradle.jvmargs=-Xmx1400m\n",
    "settings.gradle": `pluginManagement {
    repositories {
        maven { url = 'https://maven.neoforged.net/releases' }
        mavenCentral()
        gradlePluginPortal()
    }
}
rootProject.name = '${id}'
`,
    "build.gradle": `plugins {
    id 'java-library'
    id 'net.neoforged.moddev' version '${targets.modDevGradle}'
}
version = '1.0.0'
group = 'dev.gameragent'
base { archivesName = '${id}' }
java.toolchain.languageVersion = JavaLanguageVersion.of(${targets.sdkMajor})
neoForge {
    enable {
        version = '${targets.neoforge}'
        disableRecompilation = true
    }
    mods {
        create('${id}') { sourceSet(sourceSets.main) }
    }
}
tasks.withType(JavaCompile).configureEach { options.encoding = 'UTF-8' }
`,
  };
  for (const file of ["gradlew", "gradlew.bat", "TEMPLATE_LICENSE.txt"])
    generated[file] = zip.read(prefix + file);
  if (template === "blank")
    generated["src/main/java/dev/gameragent/Main.java"] =
      `package dev.gameragent;
import net.neoforged.fml.common.Mod;
@Mod("${id}")
public final class Main {}
`;
  else {
    const reference = join(repo, "reference", template);
    for (const f of files(reference, "src"))
      generated[f] = fs.readFileSync(join(reference, f));
  }
  if (!generated[sourceManifest]) {
    const hello = template === "hello-pi";
    generated[sourceManifest] = stringify({
      modLoader: "javafml",
      loaderVersion: "[4,5)",
      license: "All Rights Reserved",
      mods: [
        {
          modId: id,
          version: "1.0.0",
          displayName: hello ? "Hello Pi" : id,
          description: hello ? "Toggle a clock on the title screen." : id,
        },
      ],
      dependencies: {
        [id]: [
          {
            modId: "minecraft",
            type: "required",
            versionRange: `[${targets.minecraft}]`,
          },
          {
            modId: "neoforge",
            type: "required",
            versionRange: `[${targets.neoforge},)`,
          },
        ],
      },
    });
  }
  for (const [file, data] of Object.entries(generated))
    create(root, file, data);
  return root;
}

export async function runGradle(
  p: Paths,
  project: string,
  args: string[],
  signal?: AbortSignal,
  env?: NodeJS.ProcessEnv,
  report?: RuntimeReport,
) {
  const temp = join(p.buildRoot, "temp");
  safe(temp);
  fs.mkdirSync(temp, { recursive: true });
  const win = process.platform === "win32";
  const vars = {
    ...process.env,
    JAVA_HOME: p.javaHome,
    GRADLE_USER_HOME: p.gradleHome,
    TEMP: temp,
    TMP: temp,
    TMPDIR: temp,
    ...env,
    ...(await configureLauncherGradle(
      p.launcherGame,
      p.gradleHome,
      signal,
      report,
    )),
    JAVA_TOOL_OPTIONS:
      "-Duser.language=en -Dfile.encoding=UTF-8" +
      (win
        ? " -Djavax.net.ssl.trustStoreType=Windows-ROOT -Djavax.net.ssl.trustStore=NONE"
        : ""),
  };
  const pathKey =
    Object.keys(vars).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
  Object.assign(vars, {
    [pathKey]: join(p.javaHome, "bin") + delimiter + (process.env.PATH ?? ""),
  });
  // Use the verified local distribution without recording a machine path in the project.
  const launcher = fs.mkdtempSync(join(p.buildRoot, "w-"));
  try {
    for (const [file, data] of Object.entries(wrapperFiles(p, true)))
      create(launcher, file, data);
    return await runProcess(
      p.java,
      [
        "-classpath",
        join(launcher, wrapper),
        "org.gradle.wrapper.GradleWrapperMain",
        "--no-daemon",
        "--console=plain",
        "--max-workers=4",
        "--init-script",
        join(import.meta.dirname, "launcher-game.init.gradle"),
        "-PneoForge.neoFormRuntime.version=2.0.31",
        ...args,
      ],
      { cwd: project, env: vars, signal, timeoutMs: 1200000 },
    );
  } finally {
    fs.rmSync(launcher, { recursive: true, force: true, maxRetries: 3 });
  }
}
export function firstDiagnostic(output: string) {
  const lines = output.split(/\r?\n/);
  let start = lines.findIndex((l) => /\.java:\d+: error:/.test(l));
  if (start < 0) start = lines.findIndex((l) => l.includes("What went wrong:"));
  if (start < 0) start = Math.max(0, lines.length - 10);
  const block = lines.slice(start, start + 10);
  const next = block.findIndex((l, i) => i > 0 && /\.java:\d+: error:/.test(l));
  return block
    .slice(0, next < 0 ? undefined : next)
    .join("\n")
    .slice(0, 1800);
}
export function readBuildRecord(root: string) {
  const path = join(root, "build/record.json");
  safe(path);
  return JSON.parse(fs.readFileSync(path, "utf8"));
}
function publish(root: string, file: string, data: Buffer | string) {
  const target = join(root, file);
  safe(target);
  const tmp = file + "." + randomUUID() + ".tmp";
  create(root, tmp, data);
  fs.renameSync(join(root, tmp), target);
}
export function checkPackagedResources(
  root: string,
  zip: ReturnType<typeof openZip>,
) {
  const dir = "src/main/resources";
  checkResources(
    zip,
    files(root, dir).map((file) => file.slice(dir.length + 1)),
    (name) => fs.readFileSync(join(root, dir, name)),
  );
}
export function isMainJar(file: unknown): file is string {
  return (
    typeof file === "string" &&
    /^build\/libs\/[^/\\:\x00-\x1f]+\.jar$/.test(file) &&
    !/-((test-)?sources|javadoc|dev)\.jar$/.test(file)
  );
}

// Gradle can expand source placeholders. Both build and validation read the
// manifest NeoForge will see in the main JAR.
export function packagedMod(zip: ReturnType<typeof openZip>) {
  const meta = parse(zip.read(manifest).toString()) as Record<string, unknown>;
  if (!Array.isArray(meta.mods) || meta.mods.length !== 1)
    throw Error("INVALID_MANIFEST");
  const { modId, version } = meta.mods[0];
  if (
    typeof modId !== "string" ||
    !modId ||
    typeof version !== "string" ||
    !version
  )
    throw Error("INVALID_MANIFEST");
  return { meta, modId, version };
}

export async function buildMod(
  cwd: string,
  name: string,
  offline = false,
  signal?: AbortSignal,
) {
  const root = modDirectory(cwd, name);
  const p = await developmentPaths(cwd, signal);
  const identity = readBuildIdentity();
  const input = inputSha256(root);
  const project = fs.mkdtempSync(join(p.buildRoot, "b-"));
  try {
    for (const file of inputs(root))
      create(project, file, fs.readFileSync(join(root, file)));
    if (input !== inputSha256(project)) throw Error("INPUT_CHANGED");
    for (const [file, data] of Object.entries(wrapperFiles(p))) {
      const path = join(project, file);
      if (!safe(path)?.isFile() || !fs.readFileSync(path).equals(data))
        throw Error("WRAPPER_MISMATCH: Check the pinned Gradle Wrapper.");
    }
    const result = await runGradle(
      p,
      project,
      [...(offline ? ["--offline"] : []), "build"],
      signal,
    );
    if (result.code !== 0)
      throw Error(
        "BUILD_FAILED: " +
          firstDiagnostic(result.stderr + "\n" + result.stdout).replaceAll(
            project,
            root,
          ),
      );
    const jars = files(project, "build/libs").filter(isMainJar);
    if (jars.length !== 1)
      throw Error("MAIN_JAR_COUNT: Expected one main JAR.");
    const jar = jars[0];
    const data = fs.readFileSync(join(project, jar));
    const zip = openZip(data);
    checkPackagedResources(project, zip);
    const { modId, version } = packagedMod(zip);
    const record = {
      modId,
      version,
      inputSha256: input,
      jar,
      jarSha256: hash(data),
      ...identity,
    };
    signal?.throwIfAborted();
    if (input !== inputSha256(root) || input !== inputSha256(project))
      throw Error("INPUT_CHANGED: Rebuild after editing.");
    publish(root, jar, data);
    publish(root, "build/record.json", JSON.stringify(record, null, 2) + "\n");
    return record;
  } finally {
    fs.rmSync(project, { recursive: true, force: true, maxRetries: 3 });
  }
}
