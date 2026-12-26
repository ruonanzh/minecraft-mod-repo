import fs from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  selectLibrary,
  libraryFile,
  clientArgs,
} from "../tools/client-check/direct.mjs";
import { compileProbe } from "../tools/client-check/run.mjs";

test("Play libraries select only matching natives and reject unsafe paths", () => {
  const lib = (os, name) => ({
    name: "example:1:natives-" + name,
    rules: [{ action: "allow", os: { name: os } }],
  });
  for (const [platform, arch, os, name] of [
    ["win32", "x64", "windows", "windows"],
    ["darwin", "x64", "osx", "macos"],
    ["darwin", "arm64", "osx", "macos-arm64"],
  ]) {
    for (const which of [
      "windows",
      "windows-x86",
      "windows-arm64",
      "macos",
      "macos-arm64",
    ])
      assert.equal(
        selectLibrary(lib(os, which), platform, arch),
        which === name,
      );
    assert.equal(selectLibrary(lib("linux", "linux"), platform, arch), false);
    assert(selectLibrary({ name: "example:plain:1" }, platform, arch));
  }
  for (const path of [
    "../sneak.jar",
    "/absolute.jar",
    "C:/other.jar",
    "bad\\name.jar",
    "a;b.jar",
  ])
    assert.throws(() => libraryFile("lib", path), /LIBRARY_PATH/);
});
test("Play arguments bind one isolated directory and one ModLens agent without real credentials", () => {
  const temp = join(tmpdir(), "space path"),
    folder = join(temp, "game"),
    project = join(temp, "project");
  const neo = {
    id: "neoforge-test",
    mainClass: "cpw.mods.bootstraplauncher.BootstrapLauncher",
    arguments: { jvm: [], game: ["--launchTarget", "forgeclient"] },
  };
  const options = {
    neo,
    folder,
    temp,
    project,
    files: ["test.jar"],
    game: {
      indexId: "17",
      assetsRoot: join(temp, "assets"),
      launcherRoot: temp,
    },
    platform: "darwin",
    setup: {
      vmOptions: [
        "-javaagent:" +
          join(project, ".modlens/runtime/agent.jar") +
          "=" +
          join(project, ".modlens/runtime/connection.properties"),
      ],
    },
  };
  const args = clientArgs(options);
  assert.equal(args[args.indexOf("--gameDir") + 1], folder);
  assert.equal(args[args.indexOf("--accessToken") + 1], "0");
  assert(args.includes("-XstartOnFirstThread"));
  assert.throws(
    () =>
      clientArgs({ ...options, setup: { vmOptions: ["-javaagent:other"] } }),
    /MODLENS/,
  );
});
test("Compile once per helper source, recompile changed tests and corrupted cache, honor cancellation", async (t) => {
  const root = fs.mkdtempSync(join(tmpdir(), "probe-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const paths = { buildRoot: root, javaHome: "test", build: { key: "deps1" } };
  const source = join(root, "src/Behavior.java");
  fs.mkdirSync(join(root, "src"));
  fs.writeFileSync(source, "a");
  let runs = 0;
  const compile = async () => {
    runs++;
    fs.mkdirSync(join(root, "build/libs"), { recursive: true });
    fs.writeFileSync(join(root, "build/libs/probe.jar"), "jar" + runs);
    return { code: 0 };
  };
  const run = (signal) => compileProbe(paths, root, signal, true, compile);
  const first = await run();
  assert.equal(first.reused, false);
  assert.equal((await run()).reused, true);
  fs.writeFileSync(first.file, "bad");
  assert.equal((await run()).reused, false);
  fs.writeFileSync(source, "b");
  assert.equal((await run()).reused, false);
  paths.build.key = "deps2";
  assert.equal((await run()).reused, false);
  assert.equal(runs, 4);
  await assert.rejects(run(AbortSignal.abort()), /abort/i);
});
