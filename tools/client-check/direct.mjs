import fs from "node:fs";
import assert from "node:assert/strict";
import { join, delimiter } from "node:path";
import { runProcess } from "../../.pi/lib/proc.ts";
import { safe, digest, valid } from "../../.pi/lib/runtime-files.ts";
import { runtimeCompatibility } from "../../.pi/lib/runtime-compatibility.ts";
import { readRuntimeTargets } from "../../.pi/lib/runtime-pins.ts";

export function selectLibrary(
  lib,
  platform = process.platform,
  arch = process.arch,
) {
  const os =
    platform === "win32" ? "windows" : platform === "darwin" ? "osx" : null;
  assert(os && ["x64", "arm64"].includes(arch), "UNSUPPORTED_PLATFORM");
  let allowed = !lib.rules;
  for (const rule of lib.rules ?? []) {
    if (rule.os?.name && rule.os.name !== os) continue;
    allowed = rule.action === "allow";
  }
  const classifier = lib.name.split(":").at(-1);
  const native = os === "windows" ? "windows" : "macos";
  return (
    allowed &&
    (!classifier.startsWith("natives-") ||
      classifier === "natives-" + native + (arch === "arm64" ? "-arm64" : ""))
  );
}
export function libraryFile(root, path) {
  assert(
    typeof path === "string" &&
      path
        .split("/")
        .every(
          (part) => /^[\w.+-]+$/.test(part) && part !== "." && part !== "..",
        ) &&
      path.endsWith(".jar"),
    "LIBRARY_PATH",
  );
  return join(root, path);
}

export function clientArgs({
  neo,
  game,
  folder,
  temp,
  files,
  project,
  setup,
  platform = process.platform,
}) {
  const natives = join(temp, "natives");
  const vars = {
    version_name: neo.id,
    library_directory: join(game.launcherRoot, "libraries"),
    classpath_separator: delimiter,
  };
  const expand = (s) =>
    s.replace(/\$\{(\w+)\}/g, (_, key) => {
      assert(Object.hasOwn(vars, key), "UNKNOWN_LAUNCH_ARGUMENT");
      return vars[key];
    });
  const agent =
    "-javaagent:" +
    join(project, ".modlens/runtime/agent.jar") +
    "=" +
    join(project, ".modlens/runtime/connection.properties");
  assert.deepEqual(setup.vmOptions, [agent], "MODLENS_VM_OPTIONS");
  assert.equal(neo.mainClass, "cpw.mods.bootstraplauncher.BootstrapLauncher");
  return [
    "-Xmx2g",
    "-Duser.language=en",
    "-Dfile.encoding=UTF-8",
    ...(platform === "darwin"
      ? ["-XstartOnFirstThread"]
      : [
          "-Djavax.net.ssl.trustStoreType=Windows-ROOT",
          "-Djavax.net.ssl.trustStore=NONE",
        ]),
    "-Djava.io.tmpdir=" + temp,
    agent,
    ...[
      "java.library.path",
      "jna.tmpdir",
      "org.lwjgl.system.SharedLibraryExtractPath",
      "io.netty.native.workdir",
    ].map((k) => "-D" + k + "=" + natives),
    "-Dminecraft.launcher.brand=pi-client-check",
    "-Dminecraft.launcher.version=1",
    "-cp",
    files.join(delimiter),
    ...neo.arguments.jvm.map(expand),
    neo.mainClass,
    "--username",
    "Dev",
    "--version",
    neo.id,
    "--gameDir",
    folder,
    "--assetsDir",
    game.assetsRoot,
    "--assetIndex",
    game.indexId,
    "--uuid",
    "00000000000000000000000000000001",
    "--accessToken",
    "0",
    "--clientId",
    "0",
    "--xuid",
    "0",
    "--userType",
    "legacy",
    "--versionType",
    "release",
    ...neo.arguments.game.map(expand),
    "--width",
    "1152",
    "--height",
    "648",
  ];
}

export async function direct({
  paths,
  folder,
  temp,
  project,
  abort,
  input,
  setup,
  persistent = false,
}) {
  const game = paths.launcherGame,
    root = game.launcherRoot;
  const { minecraft, neoforge } = readRuntimeTargets();
  const id = "neoforge-" + neoforge;
  const base = join(root, "versions", id, id);
  const pin = runtimeCompatibility(minecraft, neoforge).neoForge
    .versionManifestSha256;
  const file = base + ".json";
  assert(
    safe(file)?.isFile() && (await digest(file, "sha256", abort)) === pin,
    "INVALID_PLAY_MANIFEST",
  );
  const neo = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(neo.inheritsFrom, minecraft);
  assert.equal(neo.id, id);
  const files = new Set();
  for (const lib of [...neo.libraries, ...game.manifest.libraries]) {
    if (!selectLibrary(lib)) continue;
    const a = lib.downloads.artifact;
    const jar = libraryFile(join(root, "libraries"), a.path);
    if (files.has(jar)) continue;
    // play() has already verified the pinned NeoForge files. Verify the additional vanilla libraries here.
    assert(
      !jar.includes(delimiter) &&
        (neo.libraries.includes(lib) || (await valid(jar, a, abort))),
      "INVALID_PLAY_LIBRARY: " + a.path,
    );
    files.add(jar);
  }
  files.add(base + ".jar");
  fs.mkdirSync(join(temp, "natives"));
  const args = clientArgs({
    neo,
    game,
    folder,
    temp,
    files: [...files],
    project,
    setup,
  });
  let command = args;
  if (process.platform === "win32" && args.join(" ").length > 29000) {
    const argfile = join(temp, "launch.args");
    fs.writeFileSync(argfile, args.map((s) => JSON.stringify(s)).join("\n"), {
      flag: "wx",
    });
    command = ["@" + argfile];
  }
  return runProcess(paths.java, command, {
    cwd: folder,
    env: {
      ...process.env,
      TEMP: temp,
      TMP: temp,
      TMPDIR: temp,
      ALSOFT_DRIVERS: "null",
      PI_CHECK_GAME: folder,
      PI_CHECK_INPUT: input,
    },
    signal: abort,
    // The session worker bounds each request and closes the idle client.
    timeoutMs: persistent ? 2_147_483_647 : 300000,
  });
}
