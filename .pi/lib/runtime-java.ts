import { homedir, tmpdir } from "node:os";
import assert from "node:assert/strict";
import { join, isAbsolute, dirname } from "node:path";
import fs from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { assertGameBinding, checkGamePathsWithVersion } from "./game-paths.ts";
import { assertVanillaClientPin, launcherGameInputs } from "./launcher-game.ts";
import { download, safe, valid } from "./runtime-files.ts";
import { runProcess } from "./proc.ts";
import { openZip } from "./zip.ts";
import { RuntimeIssue, runtimeFileIssue } from "./runtime-diagnostics.ts";

const rev = "6440947d1b46d8eab8a29258ab3be4d3bbf43caf";
const template = "MDK-1.21.1-ModDevGradle";
const mdkPin = {
  size: 64898,
  url: "https://codeload.github.com/NeoForgeMDKs/" + template + "/zip/" + rev,
  sha256: "b01a88989222431d086d46ba9af8ac2accf95fe0ba34121882d6f0c9563c2aa5",
};
const distPin = {
  size: 135535598,
  url: "https://services.gradle.org/distributions/gradle-9.2.1-bin.zip",
  sha256: "72f44c9f8ebcb1af43838f45ee5c4aa9c5444898b3468ab3f4af7b6076c5bc3f",
};
// Adoptium /v3/assets/latest/21/hotspot, 2026-12-16.
const packages: Record<string, [string, number, string]> = {
  "win32-x64": [
    "x64_windows",
    205447663,
    "bbebea1469996b276683c9299c227b294f85c847039c82633218186a4ad4fbf2",
  ],
  "darwin-arm64": [
    "aarch64_mac",
    199772678,
    "48067f2b7c958ed104a9d8a5749be7d25220b0a356b4d2d1bcfaab3e16ad0b14",
  ],
  "darwin-x64": [
    "x64_mac",
    193986883,
    "1b5eff1741bb83d32e2e19aade71452bb42e40f047c01d3e178d438304c9a26d",
  ],
};
export function layout() {
  const buildRoot = join(
    homedir(),
    ".gamer-agent-pi",
    "decompiled",
    "minecraft-mod-repo",
    "mc-1.21.1-neo-21.1.268-mdg-2.0.150",
  );
  const bootstrap = join(buildRoot, "bootstrap"),
    gradleHome = join(buildRoot, "gradle-home");
  safe(gradleHome);
  safe(bootstrap);
  return {
    buildRoot,
    bootstrap,
    gradleHome,
    mdk: join(bootstrap, template + "-" + rev + ".zip"),
    dist: join(bootstrap, "gradle-9.2.1-bin.zip"),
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
) {
  const options = { cwd: tools.javaHome, timeoutMs: 15000, signal };
  for (const exe of development
    ? [tools.java, tools.javac, tools.jar, tools.javap]
    : [tools.java]) {
    const r = await runProcess(
      exe,
      [
        exe === tools.java ? "-XX:-UsePerfData" : "-J-XX:-UsePerfData",
        exe === tools.javap ? "-version" : "--version",
      ],
      options,
    );
    assert(
      !r.code &&
        /^(?:(?:openjdk|java|javac|jar) )?21\b/im.test(r.stdout + r.stderr),
    );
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
    await probe(tools.javac, ["--release", "21", "Probe.java"]);
    await probe(tools.jar, ["--create", "--file", "probe.jar", "Probe.class"]);
    assert.match(
      await probe(tools.javap, ["-classpath", "probe.jar", "Probe"]),
      /class Probe/,
    );
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}
export function java21(home: string, development: boolean) {
  try {
    const tools = javaTools(home);
    const release = fs.readFileSync(join(home, "release"), "utf8");
    if (!/^JAVA_VERSION="21(?:[.+-][^"]*)?"\r?$/m.test(release)) return;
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
export function candidates(env: NodeJS.ProcessEnv = process.env) {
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

  if (win && env.ProgramFiles)
    for (const name of ["Java", "Microsoft", "Eclipse Adoptium"])
      homes.push(...children(join(env.ProgramFiles, name)));
  if (!win)
    for (const dir of [
      "/Library/Java/JavaVirtualMachines",
      join(homedir(), "Library/Java/JavaVirtualMachines"),
    ])
      homes.push(...children(dir).map((p) => join(p, "Contents", "Home")));
  return homes;
}
export async function resolveJava(
  root: string,
  development: boolean,
  install: boolean,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const { bootstrap } = layout();
  const key = process.platform + "-" + process.arch;
  const dir = join(bootstrap, "temurin-21.0.13.1-" + key);
  const privateHome = (p: string) => (win ? p : join(p, "Contents", "Home"));
  safe(dir);
  for (const home of [privateHome(dir), ...candidates()]) {
    if (!home || !isAbsolute(home)) continue;
    const tools = java21(home, development);
    if (tools)
      try {
        if (home !== process.env.JAVA_HOME)
          for (const tool of development
            ? [tools.java, tools.javac, tools.jar, tools.javap]
            : [tools.java])
            safe(tool);
        await probeTools(tools, development, install, signal);
        return tools;
      } catch {
        signal?.throwIfAborted();
      }
  }
  if (!install) throw Error("JAVA_21_MISSING");
  if (!packages[key])
    throw new RuntimeIssue(
      "UNSUPPORTED_JDK_PLATFORM",
      "JDK 21",
      `Automatic JDK installation is unavailable for ${key}.`,
      "Set JAVA_HOME to a compatible Java 21 JDK on a supported platform.",
    );
  const [flavor, size, sha256] = packages[key];
  const filename =
    "OpenJDK21U-jdk_" +
    flavor +
    "_hotspot_21.0.13.1_2." +
    (win ? "zip" : "tar.gz");
  const archive = join(bootstrap, filename);
  await download(
    archive,
    {
      size,
      sha256,
      url:
        "https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13.1%2B2/" +
        filename,
    },
    signal,
    "Temurin JDK 21.0.13.1",
  );
  const stage = fs.mkdtempSync(join(bootstrap, "jdk-"));
  const extractionIssue = (detail: string, cause?: unknown) =>
    new RuntimeIssue(
      "JDK_EXTRACTION",
      "Temurin JDK 21.0.13.1",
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
          "The extracted archive did not contain usable Java 21 tools.",
        );
      await probeTools(tools, true, true, signal);
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof RuntimeIssue) throw error;
      throw (
        runtimeFileIssue(error, "Temurin JDK 21.0.13.1") ??
        extractionIssue(
          "System tar or the extracted Java 21 tools could not run.",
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
) {
  signal?.throwIfAborted();
  const { binding, launcherVersion } = checkGamePathsWithVersion(cwd);
  assertVanillaClientPin(launcherVersion);
  const launcherGame = launcherGameInputs(
    binding.launcherRoot,
    launcherVersion,
  );
  const paths = layout();
  const tools = await resolveJava(
    binding.launcherRoot,
    true,
    install,
    signal,
  ).catch((error: unknown) => {
    if (!(error instanceof Error && error.message === "JAVA_21_MISSING"))
      throw error;
  });
  const missing: string[] = [];
  if (!tools) missing.push("JDK 21");
  const legacy = process.env.MINECRAFT_BOOTSTRAP;
  if (legacy)
    for (const [key, pin] of [
      ["mdk", mdkPin],
      ["dist", distPin],
    ] as const) {
      const other = join(
        legacy,
        key === "mdk" ? template + "-" + rev + ".zip" : "gradle-9.2.1-bin.zip",
      );
      if (!safe(paths[key]) && (await valid(other, pin, signal)))
        paths[key] = other;
    }
  const { mdk, dist } = paths;
  if (install) {
    if (dirname(mdk) === paths.bootstrap)
      await download(mdk, mdkPin, signal, template);
    if (dirname(dist) === paths.bootstrap)
      try {
        await download(dist, distPin, signal, "Gradle 9.2.1 distribution");
      } catch (error) {
        signal?.throwIfAborted();
        if (!(
          error instanceof RuntimeIssue &&
          /^(?:RUNTIME_DOWNLOAD_NETWORK|RUNTIME_DOWNLOAD_5\d\d)$/.test(
            error.code,
          )
        ))
          throw error;
        await download(
          dist,
          { ...distPin, url: distPin.url.replace("services.", "downloads.") },
          signal,
          "Gradle 9.2.1 distribution",
        );
      }
  }
  if (!(await valid(mdk, mdkPin, signal))) missing.push(template);
  else {
    const wrapper = openZip(mdk).read(
      template + "-" + rev + "/gradle/wrapper/gradle-wrapper.jar",
    );
    if (
      createHash("sha256").update(wrapper).digest("hex") !==
      "7d3a4ac4de1c32b59bc6a4eb8ecb8e612ccd0cf1ae1e99f66902da64df296172"
    )
      throw new RuntimeIssue(
        "WRAPPER_DIGEST",
        "Gradle Wrapper",
        "The Wrapper JAR failed its pinned digest check.",
        "Ask the maintainer to check the pinned MDK and Wrapper JAR before retrying.",
      );
  }
  if (!(await valid(dist, distPin, signal)))
    missing.push("Gradle 9.2.1 distribution");
  assertGameBinding(cwd, binding);
  return { paths: { ...paths, binding, launcherGame }, tools, missing };
}
