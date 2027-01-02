import { homedir, tmpdir } from "node:os";
import assert from "node:assert/strict";
import { join, isAbsolute, dirname } from "node:path";
import fs from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { assertGameBinding, checkGamePathsWithVersion } from "./game-paths.ts";
import { assertVanillaClientPin, launcherGameInputs } from "./launcher-game.ts";
import { download, downloadWithMirror, safe, valid } from "./runtime-files.ts";
import { runtimeBuildRoot } from "./runtime-layout.ts";
import type { LocalSource, RuntimeReport } from "./runtime-report.ts";
import {
  loadRuntimeLock,
  readRuntimeTargets,
  runtimeArtifactSpecs,
  type RuntimeArtifact,
} from "./runtime-pins.ts";
import { runProcess } from "./proc.ts";
import { openZip } from "./zip.ts";
import { RuntimeIssue, runtimeFileIssue } from "./runtime-diagnostics.ts";

const targets = readRuntimeTargets();
const specs = runtimeArtifactSpecs(targets);
const template = targets.mdkRepository.split("/")[1];
const temurinVersion = targets.temurin.split("+")[0];
const temurinLabel = `Temurin JDK ${temurinVersion}`;
const jdkLabel = `JDK ${targets.sdkMajor}`;
const gradleLabel = `Gradle ${targets.gradle} distribution`;
const javaVersion = new RegExp(
  String.raw`^(?:(?:openjdk|java|javac|jar) )?${targets.sdkMajor}\b`,
  "im",
);
const javaRelease = new RegExp(
  String.raw`^JAVA_VERSION="${targets.sdkMajor}(?:[.+-][^"]*)?"\r?$`,
  "m",
);
export function layout() {
  const buildRoot = runtimeBuildRoot(targets);
  const bootstrap = join(buildRoot, "bootstrap"),
    gradleHome = join(buildRoot, "gradle-home");
  safe(gradleHome);
  safe(bootstrap);
  return {
    buildRoot,
    bootstrap,
    gradleHome,
    mdk: join(bootstrap, specs.mdk.name),
    dist: join(bootstrap, specs.gradle.name),
  };
}
const win = process.platform === "win32";
function javaTools(javaHome: string) {
  const tool = (name: string) =>
    join(javaHome, "bin", name + (win ? ".exe" : ""));
  return {
    javaHome,
    java: tool("java"),
    javac: tool("javac"),
    jar: tool("jar"),
    javap: tool("javap"),
  };
}
function nativeTool(file: string) {
  const fd = fs.openSync(file, "r");
  try {
    const data = Buffer.alloc(4096);
    const n = fs.readSync(fd, data);
    if (n < 64) return false;
    if (win) {
      const offset = data.readUInt32LE(60);
      return (
        data.readUInt16LE() === 0x5a4d &&
        offset + 6 <= n &&
        data.readUInt32LE(offset) === 0x4550 &&
        data.readUInt16LE(offset + 4) ===
          (process.arch === "arm64" ? 0xaa64 : 0x8664)
      );
    }
    const cpu = process.arch === "arm64" ? 0x100000c : 0x1000007;
    if (data.readUInt32LE() === 0xfeedfacf) return data.readUInt32LE(4) === cpu;
    if (data.readUInt32BE() === 0xcafebabe) {
      for (let i = 0; i < data.readUInt32BE(4) && 8 + i * 20 + 4 <= n; i++)
        if (data.readUInt32BE(8 + i * 20) === cpu) return true;
    }
    return false;
  } finally {
    fs.closeSync(fd);
  }
}
export async function probeTools(
  tools: ReturnType<typeof javaTools>,
  development: boolean,
  install: boolean,
  signal?: AbortSignal,
  probes?: Map<string, string>,
) {
  const options = { cwd: tools.javaHome, timeoutMs: 15000, signal };
  for (const exe of development
    ? [tools.java, tools.javac, tools.jar, tools.javap]
    : [tools.java]) {
    signal?.throwIfAborted();
    let stamp: string | undefined;
    if (probes && !install) {
      const s = fs.statSync(exe, { bigint: true });
      stamp = [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].join("/");
      if (probes.get(exe) === stamp) continue;
    }
    const r = await runProcess(
      exe,
      [
        exe === tools.java ? "-XX:-UsePerfData" : "-J-XX:-UsePerfData",
        exe === tools.javap ? "-version" : "--version",
      ],
      options,
    );
    assert(!r.code && javaVersion.test(r.stdout + r.stderr));
    if (stamp) probes?.set(exe, stamp);
  }
  if (!development || !install) return;
  const cwd = fs.mkdtempSync(join(tmpdir(), "mc-jdk-"));
  try {
    fs.writeFileSync(join(cwd, "Probe.java"), "final class Probe {}");
    const probe = async (file: string, args: string[]) => {
      const r = await runProcess(file, args, { ...options, cwd });
      assert.equal(r.code, 0);
      return r.stdout;
    };
    await probe(tools.javac, [
      "--release",
      String(targets.sdkMajor),
      "Probe.java",
    ]);
    await probe(tools.jar, ["--create", "--file", "probe.jar", "Probe.class"]);
    assert.match(
      await probe(tools.javap, ["-classpath", "probe.jar", "Probe"]),
      /class Probe/,
    );
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}
export function java21(
  home: string,
  development: boolean,
  expectedRuntimeVersion?: string,
) {
  try {
    const tools = javaTools(home);
    const release = fs.readFileSync(join(home, "release"), "utf8");
    if (!javaRelease.test(release)) return;
    if (expectedRuntimeVersion) {
      const runtime = /^JAVA_RUNTIME_VERSION="([^"]+)"\r?$/m.exec(release)?.[1];
      if (
        runtime !== expectedRuntimeVersion &&
        runtime !== expectedRuntimeVersion + "-LTS"
      )
        return;
    }
    const os = /^OS_NAME="([^"]*)"/m.exec(release)?.[1];
    const arch = /^OS_ARCH="([^"]*)"/m.exec(release)?.[1];
    if (os && !(win ? /^Windows/i : /^(?:Darwin|Mac OS X|macOS)$/i).test(os))
      return;
    if (
      arch &&
      !(
        process.arch === "arm64"
          ? /^(?:arm64|aarch64)$/i
          : /^(?:x86_64|amd64|x64)$/i
      ).test(arch)
    )
      return;
    for (const file of development
      ? [tools.java, tools.javac, tools.jar, tools.javap]
      : [tools.java]) {
      if (!fs.statSync(file).isFile() || !nativeTool(file)) return;
      fs.accessSync(file, fs.constants.X_OK);
    }
    return tools;
  } catch {
    return;
  }
}
function children(p: string) {
  try {
    return fs
      .readdirSync(p, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => join(p, d.name));
  } catch {
    return [];
  }
}
function javaCandidates(env: NodeJS.ProcessEnv) {
  const homes = [env.JAVA_HOME];
  if (win && env.LOCALAPPDATA)
    homes.push(
      join(
        env.LOCALAPPDATA,
        "Packages",
        "Microsoft.4297127D64EC6_8wekyb3d8bbwe",
        "LocalCache",
        "Local",
        "runtime",
        "java-runtime-delta",
        "windows-x64",
        "java-runtime-delta",
      ),
    );
  const platforms = win ? ["windows-x64"] : ["mac-os-arm64", "mac-os"];
  const runtimes: string[] = [];
  if (win && env["ProgramFiles(x86)"])
    runtimes.push(
      join(env["ProgramFiles(x86)"], "Minecraft Launcher", "runtime"),
    );
  for (const runtime of runtimes)
    for (const platform of platforms) {
      const dir = join(
        runtime,
        "java-runtime-delta",
        platform,
        "java-runtime-delta",
      );
      homes.push(dir, join(dir, "jre.bundle", "Contents", "Home"));
    }

  const launcherEnd = homes.length;
  if (win && env.ProgramFiles)
    for (const name of ["Java", "Microsoft", "Eclipse Adoptium"])
      homes.push(...children(join(env.ProgramFiles, name)));
  if (!win)
    for (const dir of [
      "/Library/Java/JavaVirtualMachines",
      join(homedir(), "Library/Java/JavaVirtualMachines"),
    ])
      homes.push(...children(dir).map((p) => join(p, "Contents", "Home")));
  return homes.map<{ home: string | undefined; source: LocalSource }>((home, i) => ({
    home,
    source: i === 0 ? "environment" : i < launcherEnd ? "launcher" : "system",
  }));
}
export function candidates(env: NodeJS.ProcessEnv = process.env) {
  return javaCandidates(env).map(({ home }) => home);
}
export async function resolveJava(
  root: string,
  development: boolean,
  install: boolean,
  signal?: AbortSignal,
  report?: RuntimeReport,
  probes?: Map<string, string>,
) {
  signal?.throwIfAborted();
  const { bootstrap } = layout();
  const key = process.platform + "-" + process.arch;
  const dir = join(bootstrap, `temurin-${targets.temurin}-${key}`);
  const privateHome = (p: string) => (win ? p : join(p, "Contents", "Home"));
  const legacyHome = privateHome(
    join(bootstrap, `temurin-${temurinVersion}-${key}`),
  );
  safe(dir);
  const managed = [privateHome(dir), legacyHome].map((home) => ({
    home, source: "cache" as const,
  }));
  for (const { home, source } of [...managed, ...javaCandidates(process.env)]) {
    if (!home || !isAbsolute(home)) continue;
    const tools = java21(
      home,
      development,
      home === legacyHome ? targets.temurin : undefined,
    );
    if (tools)
      try {
        if (home !== process.env.JAVA_HOME)
          for (const tool of development
            ? [tools.java, tools.javac, tools.jar, tools.javap]
            : [tools.java])
            safe(tool);
        await probeTools(tools, development, install, signal, probes);
        report?.record(development ? jdkLabel : `Java ${targets.sdkMajor}`, source);
        return tools;
      } catch {
        signal?.throwIfAborted();
      }
  }
  if (!install) throw Error("JAVA_21_MISSING");
  const artifacts = loadRuntimeLock().artifacts;
  const pin = (Object.values(artifacts) as RuntimeArtifact[]).find(
    (artifact) =>
      artifact.platform === process.platform && artifact.arch === process.arch,
  );
  if (!pin)
    throw new RuntimeIssue(
      "UNSUPPORTED_JDK_PLATFORM",
      jdkLabel,
      `Automatic JDK installation is unavailable for ${key}.`,
      `Set JAVA_HOME to a compatible Java ${targets.sdkMajor} JDK on a supported platform.`,
    );
  const archive = join(bootstrap, pin.name);
  const archiveResult = await download(archive, pin, signal, temurinLabel);
  report?.record(temurinLabel + " archive", archiveResult.source);
  const stage = fs.mkdtempSync(join(bootstrap, "jdk-"));
  const extractionIssue = (detail: string, cause?: unknown) =>
    new RuntimeIssue(
      "JDK_EXTRACTION",
      temurinLabel,
      detail,
      "Check the system tar utility and runtime cache before retrying.",
      cause,
    );
  try {
    // Only unpack an exact, pinned vendor archive.
    const tar = win
      ? join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe")
      : "/usr/bin/tar";
    try {
      const result = await runProcess(
        tar,
        ["-xf", archive, "--strip-components", "1"],
        { cwd: stage, signal },
      );
      if (result.code)
        throw extractionIssue(`System tar exited with code ${result.code}.`);
      const tools = java21(privateHome(stage), true);
      if (!tools)
        throw extractionIssue(
          `The extracted archive did not contain usable Java ${targets.sdkMajor} tools.`,
        );
      await probeTools(tools, true, true, signal);
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof RuntimeIssue) throw error;
      throw (
        runtimeFileIssue(error, temurinLabel) ??
        extractionIssue(
          `System tar or the extracted Java ${targets.sdkMajor} tools could not run.`,
          error,
        )
      );
    }
    signal?.throwIfAborted();
    const old = dir + "." + randomUUID();
    const existed = !!safe(dir);
    if (existed) fs.renameSync(dir, old);
    try {
      fs.renameSync(stage, dir);
    } catch (error) {
      if (existed) fs.renameSync(old, dir);
      throw error;
    }
    return javaTools(privateHome(dir));
  } finally {
    fs.rmSync(stage, { force: true, recursive: true });
  }
}
export async function developmentPaths(
  cwd: string,
  signal?: AbortSignal,
  install = false,
) {
  const { paths, tools, missing } = await developmentPrerequisites(
    cwd,
    signal,
    install,
  );
  if (!tools) throw Error("JAVA_21_MISSING");
  if (missing.length) throw Error("MDK_OR_GRADLE_MISSING");
  return { ...paths, ...tools };
}

export async function developmentPrerequisites(
  cwd: string,
  signal?: AbortSignal,
  install = false,
  report?: RuntimeReport,
) {
  signal?.throwIfAborted();
  const { binding, launcherVersion } = checkGamePathsWithVersion(cwd);
  assertVanillaClientPin(launcherVersion);
  report?.record(`Minecraft ${targets.minecraft} client`, "launcher");
  const launcherGame = launcherGameInputs(
    binding.launcherRoot,
    launcherVersion,
  );
  const { mdk: mdkPin, gradle: distPin, wrapper: wrapperPin } =
    loadRuntimeLock().artifacts;
  const paths = layout();
  const tools = await resolveJava(
    binding.launcherRoot,
    true,
    install,
    signal,
    report,
  ).catch((error: unknown) => {
    if (!(error instanceof Error && error.message === "JAVA_21_MISSING"))
      throw error;
  });
  const missing: string[] = [];
  if (!tools) missing.push(jdkLabel);
  const legacy = process.env.MINECRAFT_BOOTSTRAP;
  if (legacy)
    for (const [key, pin] of [
      ["mdk", mdkPin],
      ["dist", distPin],
    ] as const) {
      const other = join(legacy, pin.name);
      if (!safe(paths[key]) && (await valid(other, pin, signal))) {
        paths[key] = other;
        report?.record(key === "mdk" ? "NeoForge MDK" : gradleLabel, "bootstrap");
      }
    }
  const { mdk, dist } = paths;
  if (install) {
    if (dirname(mdk) === paths.bootstrap) {
      const result = await download(mdk, mdkPin, signal, template);
      report?.record("NeoForge MDK", result.source);
    }
    if (dirname(dist) === paths.bootstrap) {
      const result = await downloadWithMirror(dist, distPin, signal, gradleLabel);
      report?.record(gradleLabel, result.source);
    }
  }
  if (!(await valid(mdk, mdkPin, signal))) missing.push(template);
  else {
    const wrapper = openZip(mdk).read(wrapperPin.entry);
    if (createHash("sha256").update(wrapper).digest("hex") !== wrapperPin.sha256)
      throw new RuntimeIssue(
        "WRAPPER_DIGEST",
        "Gradle Wrapper",
        "The Wrapper JAR failed its pinned digest check.",
        "Ask the maintainer to check the pinned MDK and Wrapper JAR before retrying.",
      );
  }
  if (!(await valid(dist, distPin, signal))) missing.push(gradleLabel);
  assertGameBinding(cwd, binding);
  return { paths: { ...paths, binding, launcherGame }, tools, missing };
}
