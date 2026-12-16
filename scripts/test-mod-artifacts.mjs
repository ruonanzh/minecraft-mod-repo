import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32 } from "node:zlib";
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
const main = Buffer.from(
  "yv66vgAAAEEADgoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWBwAIAQAETWFpbgEABENvZGUBABlSdW50aW1lVmlzaWJsZUFubm90YXRpb25zAQAeTG5ldC9uZW9mb3JnZWQvZm1sL2NvbW1vbi9Nb2Q7AQAFdmFsdWUBAAdwaV9sYW1wACEABwACAAAAAAABAAEABQAGAAEACQAAABEAAQABAAAABSq3AAGxAAAAAAABAAoAAAALAAEACwABAAxzAA0=",
  "base64",
);
import { createHash } from "node:crypto";
import {
  inputSha256,
  toolchain,
  toolchainSha256,
} from "../.pi/lib/mod-build.ts";
import { validateMod } from "../.pi/lib/mod-artifacts.ts";
import { applyInstallation } from "../.pi/lib/mod-installation.ts";
const manifest = "META-INF/neoforge.mods.toml";
const source = fs.readFileSync(
  new URL(
    "../reference/pi-lamp/src/main/resources/" + manifest,
    import.meta.url,
  ),
  "utf8",
);
function project(t) {
  const cwd = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-lint-")));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const mod = join(cwd, "your_mods/example");
  function put(name, data) {
    fs.mkdirSync(join(mod, name, ".."), { recursive: true });
    fs.writeFileSync(join(mod, name), data);
  }
  function build(toml = source, entry = main, version = "1.0.0") {
    const jar = "build/libs/pi_lamp-" + version + ".jar";
    put(
      "build.gradle",
      "version = '" +
        version +
        "'\nbase { archivesName = 'pi_lamp' }\nneoForge { enable { version = '21.1.268' } }",
    );
    put("settings.gradle", "rootProject.name = 'pi_lamp'");
    put("src/main/resources/" + manifest, toml);
    put("src/main/java/Main.java", '@Mod("pi_lamp") public class Main {}');
    const buf = zip({ [manifest]: toml, "Main.class": entry });
    put(jar, buf);
    put(
      "build/record.json",
      JSON.stringify({
        modId: "pi_lamp",
        version,
        toolchain,
        toolchainSha256,
        inputSha256: inputSha256(mod),
        jar,
        jarSha256: createHash("sha256").update(buf).digest("hex"),
      }),
    );
  }
  return { cwd, mod, put, build, check: () => validateMod(cwd, mod) };
}
test("Only the current build with valid dependencies and class annotations passes", async (t) => {
  const { put, build, check } = project(t);
  build();
  const ok = await check();
  fs.appendFileSync(ok.jar, "edit");
  await assert.rejects(check(), /DIGEST/);
  build();
  put("src/Changed.java", "bad");
  await assert.rejects(check(), /STALE/);
  for (const bad of [
    source.replace("[4,5)", "[5,)"),
    source.replace("[1.21.1]", "[1,1.21.1)"),
    source.replace("minecraft", "neoforge"),
    source.replace("required", "optional"),
  ]) {
    build(bad);
    await assert.rejects(check());
  }
  build(
    source,
    Buffer.from(
      main.toString("latin1").replace("pi_lamp", "another"),
      "latin1",
    ),
  );
  await assert.rejects(check(), /ENTRY/);
});
test("Upgrade, duplicate, external edits and uninstall", async (t) => {
  const { cwd, mod, build, check } = project(t);
  const dir = join(cwd, "mods");
  fs.mkdirSync(dir);
  const binding = {
    launcherRoot: cwd,
    profileFile: "launcher_profiles.json",
    profileKey: "player",
    gameDir: cwd,
    versionId: "neoforge-21.1.268",
  };
  const record = join(mod, ".pi-mod.json");
  const info = () => JSON.parse(fs.readFileSync(record));
  fs.mkdirSync(mod, { recursive: true });
  fs.writeFileSync(record, JSON.stringify({ keep: 123 }));
  const apply = (artifact) => applyInstallation(mod, binding, artifact);
  build();
  const a = { ...(await check()), runId: "one" };
  apply(a);
  const installed = () =>
    fs.statSync(join(dir, "pi_lamp-1.0.0.jar"), { bigint: true });
  const original = installed();
  apply(a);
  assert.equal(installed().ino, original.ino);
  assert.equal(installed().mtimeNs, original.mtimeNs);
  assert.deepEqual(info(), {
    keep: 123,
    name: "pi_lamp",
    installedDir: "pi_lamp-1.0.0.jar",
    artifactHash: a.jarSha256,
    instance: binding,
  });
  assert.throws(
    () => applyInstallation(mod, { ...binding, profileKey: "changed" }),
    /WRONG_INSTANCE/,
  );
  const file = join(dir, "pi_lamp-1.0.0.jar");
  fs.copyFileSync(file, join(dir, "other.jar"));
  assert.throws(() => apply(a), /DUPLICATE/);
  fs.unlinkSync(join(dir, "other.jar"));
  fs.linkSync(file, join(dir, "other.jar"));
  assert.throws(() => apply(), /INVALID_FILE/);
  fs.unlinkSync(join(dir, "other.jar"));
  fs.writeFileSync(join(dir, "other.jar"), zip({ "info.txt": "keep" }));
  fs.mkdirSync(join(cwd, "saves"));
  fs.writeFileSync(join(cwd, "saves", "world"), "keep");
  build(source.replace("1.0.0", "2.0.0"), main, "2.0.0");
  const b = { ...(await check()), runId: "two" };
  const target = join(dir, "pi_lamp-2.0.0.jar");
  const { linkSync, copyFileSync, writeFileSync } = fs;
  for (const fault of ["link", "race", "pending", "stage", "old"]) {
    try {
      fs.copyFileSync = (src, dst, ...opts) => {
        if (dst === target) {
          writeFileSync(dst, "partial");
          throw Error("PARTIAL_COPY");
        }
        return copyFileSync(src, dst, ...opts);
      };
      fs.writeFileSync = (file, data, ...opts) => {
        if (
          ["pending", "stage", "old"].includes(fault) &&
          file.includes("." + fault)
        ) {
          writeFileSync(file, "partial", ...opts);
          throw Error("SHORT_WRITE");
        }
        return writeFileSync(file, data, ...opts);
      };
      fs.linkSync = (src, dst) => {
        if (dst === target && fault === "race")
          writeFileSync(dst, fs.readFileSync(b.jar), { flag: "wx" });
        linkSync(src, dst);
        if (dst === target && fault === "link") throw Error("LINK_INTERRUPTED");
      };
      assert.throws(() => apply(b), /LINK_INTERRUPTED|EEXIST|SHORT_WRITE/);
      assert.deepEqual(fs.readFileSync(file), fs.readFileSync(a.jar));
      if (fault === "race") {
        assert.deepEqual(fs.readFileSync(target), fs.readFileSync(b.jar));
        fs.unlinkSync(target);
      }
      assert(!fs.existsSync(target));
    } finally {
      Object.assign(fs, { linkSync, copyFileSync, writeFileSync });
    }
  }
  const rename = fs.renameSync;
  try {
    fs.renameSync = (src, dest) => {
      if (src.endsWith(".pending")) throw Error("INTERRUPTED");
      return rename(src, dest);
    };
    assert.throws(() => apply(b), /INTERRUPTED/);
    assert.equal(info().artifactHash, a.jarSha256);
    assert.deepEqual(fs.readFileSync(file), fs.readFileSync(a.jar));
  } finally {
    fs.renameSync = rename;
  }
  apply(b);
  assert(!fs.existsSync(file));
  const newer = join(dir, "pi_lamp-2.0.0.jar");
  fs.appendFileSync(newer, "bad");
  assert.throws(() => apply(), /CHANGED/);
  fs.copyFileSync(b.jar, newer);
  apply();
  assert(!fs.existsSync(newer));
  assert.deepEqual(info(), { keep: 123, name: "pi_lamp" });
  assert(fs.existsSync(b.jar));
  assert(fs.existsSync(join(dir, "other.jar")));
  assert.equal(fs.readFileSync(join(cwd, "saves", "world"), "utf8"), "keep");
});

import { importTestExtension } from "./extension-test-stubs.mjs";
test("Extensions load, validation leaves files intact, installation requires binding and evidence", async (t) => {
  const { cwd, mod, build } = project(t);
  build();
  const tools = {};
  for (const name of ["lint", "install"]) {
    const { default: register } = await importTestExtension(
      "../.pi/extensions/mod-" + name + ".ts",
    );
    register({
      registerTool(tool) {
        tools[tool.name] = tool;
      },
    });
  }
  const entries = [];
  const run = (name, args) =>
    tools[name].execute("id", args, undefined, undefined, {
      cwd,
      sessionManager: { getEntries: () => entries },
    });
  const snapshot = () =>
    fs
      .readdirSync(cwd, { recursive: true })
      .map((f) => [f, fs.statSync(join(cwd, f)).mtimeMs]);
  const before = snapshot();
  assert((await run("validate_mod", { modDir: mod })).details.ok);
  assert.deepEqual(snapshot(), before);
  const install = () => run("install_mod", { action: "install" });
  assert.equal((await install()).details.reason, "NO_BOUND_MOD");
  entries.push({ type: "custom", customType: "mod", data: { modPath: mod } });
  assert.equal(
    (await run("install_mod", { action: "install", modDir: "your_mods/other" }))
      .details.reason,
    "WRONG_PROJECT",
  );
  const { choose, profile, profiles } = fixture(cwd);
  choose();
  const failed = await install();
  assert.equal(failed.details.reason, "CLIENT_TEST_REQUIRED");

  assert(!fs.existsSync(join(profile.gameDir, "mods")));
  profiles({});
  assert.notEqual((await install()).details.reason, "CLIENT_TEST_REQUIRED");
  entries.push({ type: "custom", customType: "game-helper" });
  await assert.rejects(install(), /READ_ONLY/);
});
import { setGameDir } from "../.pi/lib/game-paths.ts";
import { mkdirSync, writeFileSync } from "node:fs";
const json = (path, data) => writeFileSync(path, JSON.stringify(data));
const primary = "launcher_profiles.json",
  store = "launcher_profiles_microsoft_store.json";
const target = "neoforge-21.1.268",
  base = "1.21.1";
function fixture(cwd) {
  const root = join(cwd, "中文 launcher"),
    gameDir = join(cwd, "中文 game");
  mkdirSync(gameDir);
  function version(id, fields) {
    const dir = join(root, "versions", id);
    mkdirSync(dir, { recursive: true });
    json(join(dir, id + ".json"), { id, ...fields });
  }
  version(base, {
    downloads: {
      client: { size: 3, sha1: createHash("sha1").update("jar").digest("hex") },
    },
  });
  const jar = join(root, "versions", base, base + ".jar");
  writeFileSync(jar, "jar");
  const child = {
    inheritsFrom: base,
    arguments: {
      game: ["--fml.mcVersion", base, "--fml.neoForgeVersion", "21.1.268"],
    },
  };
  version(target, child);
  const profile = { gameDir, lastVersionId: target };
  const profiles = (entries, file = primary) =>
    json(join(root, file), { profiles: entries, secret: "hidden" });
  profiles({ player: profile });
  const choose = (extra = {}) =>
    setGameDir(cwd, { path: root, profileKey: "player", ...extra });
  return { cwd, root, profile, profiles, choose, version, child, jar };
}
