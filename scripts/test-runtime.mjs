import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32 } from "node:zlib";
import { openZip } from "../.pi/lib/zip.ts";
import { assertWritableSession } from "../.pi/lib/session.ts";
import { runProcess } from "../.pi/lib/proc.ts";
import { download, digest } from "../.pi/lib/runtime-files.ts";
function zip(parts) {
  const members = [];
  const directory = [];
  let offset = 0;
  for (const [path, xml] of Object.entries(parts)) {
    const name = Buffer.from(path);
    const data = Buffer.from(xml, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(33, 12); // 1980-01-01 in the ZIP date format.
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    local.copy(central, 6, 4, 28);
    central.writeUInt32LE(offset, 42);
    members.push(local, name, data);
    directory.push(central, name);
    offset += local.length + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(directory.length / 2, 8);
  end.writeUInt16LE(directory.length / 2, 10);
  end.writeUInt32LE(
    directory.reduce((length, member) => length + member.length, 0),
    12,
  );
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...members, ...directory, end]);
}
test("archive paths, bounds and CRC", () => {
  const buf = zip({ sample: "hello" });
  assert.equal(openZip(buf).read("sample").toString(), "hello");
  assert.throws(() => openZip(buf).read("sample", 4));
  assert.throws(() => openZip(zip({ "../bad": "x" })));
  buf[36] ^= 1;
  assert.throws(() => openZip(buf).read("sample"));
});
test("helper and missing session rejected", () => {
  const call = (entries) =>
    assertWritableSession({ sessionManager: { getEntries: () => entries } });
  call([]);
  assert.throws(() => call([{ type: "custom", customType: "game-helper" }]));
  assert.throws(() => assertWritableSession({}));
});
test("nonzero child and timeout", async () => {
  assert.equal(
    (
      await runProcess(process.execPath, ["-e", "process.exit(2)"], {
        cwd: tmpdir(),
      })
    ).code,
    2,
  );
  await assert.rejects(
    runProcess(process.execPath, ["-e", "setInterval(()=>{},1000)"], {
      cwd: tmpdir(),
      timeoutMs: 150,
    }),
    /timeout/i,
  );
});
test("verified download and reuse", async (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-runtime-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = join(root, "x");
  let n = 0;
  t.mock.method(globalThis, "fetch", async () => {
    n++;
    return new Response("abc");
  });
  const pin = {
    url: "https://libraries.minecraft.net/a",
    size: 3,
    sha1: "a9993e364706816aba3e25717850c26c9cd0d89d",
  };
  await download(file, pin);
  await download(file, pin);
  assert.equal(n, 1);
  assert.equal(await digest(file, "sha1"), pin.sha1);
  await assert.rejects(download(join(root, "bad"), { ...pin, size: 1 }));
  assert.deepEqual(fs.readdirSync(root), ["x"]);
  await assert.rejects(download(file, pin, AbortSignal.abort()));
});
test("managed publication rolls back and preserves conflicts", async (t) => {
  const { publish } = await import("../.pi/lib/runtime-play.ts");
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-publish-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const stage = join(root, "stage"),
    gameDir = join(root, "game"),
    profileFile = "launcher_profiles.json";
  fs.mkdirSync(stage);
  fs.writeFileSync(join(stage, "jar"), "test");
  const files = new Map([["jar", await digest(join(stage, "jar"))]]);
  const binding = {
    launcherRoot: root,
    profileFile,
    gameDir,
    profileKey: "managed",
    versionId: "target",
    modInstallDir: join(gameDir, "mods"),
    phase: "planned",
  };
  const profile = join(root, profileFile),
    original = JSON.stringify({
      profiles: { keep: { name: "original" } },
      version: 6,
    });
  fs.writeFileSync(profile, original);
  const receipt = join(root, "receipt");
  fs.writeFileSync(receipt, "prior receipt");
  const apply = (finish) =>
    publish(binding, stage, files, () => {}, finish, undefined, receipt);
  await assert.rejects(
    apply(() => {
      throw Error("interrupt");
    }),
    /interrupt/,
  );
  assert.equal(fs.readFileSync(receipt, "utf8"), "prior receipt");
  assert.equal(fs.readFileSync(profile, "utf8"), original);
  assert.equal(fs.existsSync(gameDir), false);
  assert.equal(fs.existsSync(join(root, "jar")), false);
  fs.writeFileSync(join(root, "jar"), "conflict");
  await assert.rejects(apply(() => {}));
  assert.equal(fs.readFileSync(join(root, "jar"), "utf8"), "conflict");
  fs.unlinkSync(join(root, "jar"));
  await apply(() => {});
  assert.equal(JSON.parse(fs.readFileSync(receipt)).jar, files.get("jar"));
  const profiles = JSON.parse(fs.readFileSync(profile)).profiles;
  assert.equal(profiles.keep.name, "original");
  assert.equal(profiles.managed.gameDir, gameDir);
  assert.equal(fs.readFileSync(join(root, "jar"), "utf8"), "test");
});

test("ignore unrelated Java, detect Windows and macOS game processes", async () => {
  const { launcherBusy } = await import("../.pi/lib/runtime-play.ts");
  assert.equal(launcherBusy("java.exe GradleDaemon\njavaw.exe IDE"), false);
  for (const command of [
    "MinecraftLauncher.exe --foo",
    "/Applications/Minecraft Launcher.app/Contents/MacOS/launcher",
    "javaw.exe --launchTarget forgeclient",
    "java net.minecraft.client.main.Main",
  ])
    assert.ok(launcherBusy(command));
});
test("runtime extensions load and refuse writes without a writable session", async (t) => {
  const { importTestExtension } = await import("./extension-test-stubs.mjs");
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-load-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ctx = {
    cwd: root,
    sessionManager: {
      getEntries: () => [{ type: "custom", customType: "game-helper" }],
    },
  };
  const tools = {};
  for (const action of ["check", "install"]) {
    const mod = await importTestExtension(
      new URL("../.pi/extensions/runtime-" + action + ".ts", import.meta.url)
        .href,
    );
    mod.default({ registerTool: (tool) => (tools[tool.name] = tool) });
  }
  for (const mode of ["play", "development"]) {
    const result = await tools.check_runtime.execute(
      "",
      { mode },
      undefined,
      undefined,
      ctx,
    );
    assert.equal(result.details.ok, false);
    assert.match(result.content[0].text, /FAIL:.*\nNEXT:/);
    await assert.rejects(
      tools.install_runtime.execute("", { mode }, undefined, undefined, ctx),
      /READ_ONLY/,
    );
  }
  assert.deepEqual(fs.readdirSync(root), []);
});
test("JRE does not satisfy JDK checks", async (t) => {
  const { java21 } = await import("../.pi/lib/runtime-java.ts");
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-java-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(join(root, "bin"));
  const touch = (name) =>
    fs.writeFileSync(
      join(root, "bin", name + (process.platform === "win32" ? ".exe" : "")),
      fs.readFileSync(process.execPath).subarray(0, 4096),
      { mode: 0o755 },
    );
  touch("java");
  fs.writeFileSync(join(root, "release"), 'JAVA_VERSION="21.0.13"');
  assert.ok(java21(root, false));
  assert.equal(java21(root, true), undefined);
  for (const name of ["javac", "jar", "javap"]) touch(name);
  assert.ok(java21(root, true));
  fs.writeFileSync(join(root, "release"), 'JAVA_VERSION="21"\nOS_ARCH="s390x"');
  assert.equal(java21(root, true), undefined);
  fs.writeFileSync(join(root, "release"), 'JAVA_VERSION="21"\nOS_NAME="Other"');
  assert.equal(java21(root, true), undefined);
  fs.writeFileSync(join(root, "release"), 'JAVA_VERSION="21"');
  fs.truncateSync(
    join(root, "bin", process.platform === "win32" ? "javac.exe" : "javac"),
    0,
  );
  assert.equal(java21(root, true), undefined);
  fs.writeFileSync(join(root, "release"), 'JAVA_VERSION="25"');
  assert.equal(java21(root, true), undefined);
});

test("abort before publication keeps prior launcher bytes", async (t) => {
  const { publish } = await import("../.pi/lib/runtime-play.ts");
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-interrupt-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const stage = join(root, "stage"),
    gameDir = join(root, "game"),
    profileFile = "launcher_profiles.json";
  fs.mkdirSync(stage);
  fs.writeFileSync(join(stage, "jar"), "test");
  const files = new Map([["jar", await digest(join(stage, "jar"))]]);
  const binding = {
    launcherRoot: root,
    profileFile,
    gameDir,
    profileKey: "managed",
    versionId: "target",
    modInstallDir: join(gameDir, "mods"),
    phase: "planned",
  };
  const profile = join(root, profileFile),
    initial = JSON.stringify({ profiles: {}, version: 6 });
  fs.writeFileSync(profile, initial);
  const ctrl = new AbortController();
  await assert.rejects(
    publish(
      binding,
      stage,
      files,
      () => ctrl.abort(),
      () => assert.fail(),
      ctrl.signal,
    ),
    { name: "AbortError" },
  );
  assert.equal(fs.readFileSync(profile, "utf8"), initial);
  assert.equal(fs.existsSync(join(root, "jar")), false);
  assert.equal(fs.existsSync(gameDir), false);
});

test("recover only matching workspace, profile and instance after hard exit", async (t) => {
  const { recovery } = await import("../.pi/lib/runtime-recovery.ts");
  const { completeRecovery } = await import("../.pi/lib/runtime-play.ts");
  const { runProcess } = await import("../.pi/lib/proc.ts");
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-recovery-")));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  const gameDir = join(root, "gamer-agent-1.21.1"),
    profileFile = "launcher_profiles.json";
  const binding = {
    launcherRoot: root,
    profileFile,
    gameDir,
    profileKey: "gamer-agent-neoforge-1211",
    versionId: "neoforge-21.1.268",
    modInstallDir: join(gameDir, "mods"),
    phase: "planned",
    managed: true,
  };
  const profile = join(root, profileFile),
    initial = JSON.stringify({ profiles: {}, version: 6 });
  fs.writeFileSync(profile, initial);
  const url = new URL("../.pi/lib/runtime-play.ts", import.meta.url);
  const code =
    "import {publish} from " +
    JSON.stringify(url.href) +
    ";await publish(" +
    JSON.stringify(binding) +
    ",process.cwd(),new Map(),()=>{},()=>process.exit(19),undefined,undefined,process.cwd())";
  assert.equal(
    (
      await runProcess(process.execPath, ["--input-type=module", "-e", code], {
        cwd: root,
      })
    ).code,
    19,
  );
  assert.equal(recovery(root, binding).phase, "after");
  assert.equal(recovery(gameDir, binding), undefined);
  fs.writeFileSync(profile, initial);
  assert.equal(recovery(root, binding).phase, "before");
  fs.writeFileSync(profile, initial + " ");
  assert.throws(() => recovery(root, binding));
  fs.writeFileSync(profile, initial);
  fs.renameSync(gameDir, gameDir + "-prior");
  fs.mkdirSync(binding.modInstallDir, { recursive: true });
  assert.throws(() => recovery(root, binding));
  fs.renameSync(gameDir, gameDir + "-other");
  fs.renameSync(gameDir + "-prior", gameDir);
  let activated = false;
  completeRecovery(root, binding, () => {
    activated = true;
  });
  assert.equal(activated, true);
  assert.equal(recovery(root, binding), undefined);
  assert.equal(
    JSON.parse(fs.readFileSync(profile)).profiles[binding.profileKey].gameDir,
    gameDir,
  );
  assert.throws(() => completeRecovery(root, binding, () => assert.fail()));
});
test("actual instance has digest evidence at first post-link interruption", async (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-post-link-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const stage = join(root, "stage"),
    receipt = join(root, "receipt");
  fs.mkdirSync(stage);
  fs.writeFileSync(join(root, "profile"), "{}");
  fs.writeFileSync(join(stage, "generated.jar"), "test");
  const binding = {
    launcherRoot: root,
    profileFile: "profile",
    phase: "actual",
    modInstallDir: join(root, "mods"),
  };
  const hash = await digest(join(stage, "generated.jar"));
  const url = new URL("../.pi/lib/runtime-play.ts", import.meta.url);
  const code =
    "import {publish} from " +
    JSON.stringify(url.href) +
    ";await publish(" +
    JSON.stringify(binding) +
    ",'stage',new Map([['generated.jar','" +
    hash +
    "']]),()=>process.exit(23),()=>{},undefined,'receipt')";
  assert.equal(
    (
      await runProcess(process.execPath, ["--input-type=module", "-e", code], {
        cwd: root,
      })
    ).code,
    23,
  );
  assert.equal(
    JSON.parse(fs.readFileSync(receipt))["generated.jar"],
    await digest(join(root, "generated.jar")),
  );
});
test("launcher selection and PATH do not add executable Java candidates", async () => {
  const { candidates } = await import("../.pi/lib/runtime-java.ts");
  const homes = candidates({
    PATH: join(tmpdir(), "other", "bin"),
    JAVA_HOME: join(tmpdir(), "selected"),
  });
  assert.ok(homes.includes(join(tmpdir(), "selected")));
  assert.ok(
    !homes.some(
      (home) =>
        home?.startsWith(join(tmpdir(), "runtime")) ||
        home === join(tmpdir(), "other"),
    ),
  );
});
test("development targets reject play mode and list uncached GameTest dependencies without writing", async (t) => {
  const { runRuntime } = await import("../.pi/lib/runtime.ts");
  const { gameTestMissing } = await import("../tools/game-test/runtime.ts");
  const dir = fs.mkdtempSync(join(tmpdir(), "mc-dev-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const target of ["client", "gametest"])
    await assert.rejects(
      runRuntime(dir, false, "play", undefined, target),
      /INVALID_TARGET/,
    );
  await assert.rejects(
    runRuntime(dir, false, "development", undefined, "unknown"),
    /INVALID_TARGET/,
  );
  assert(
    gameTestMissing(dir).some((s) =>
      s.includes("netty-transport-native-epoll"),
    ),
  );
  assert.deepEqual(fs.readdirSync(dir), []);
});
