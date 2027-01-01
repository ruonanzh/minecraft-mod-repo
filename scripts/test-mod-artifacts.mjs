import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { applyInstallation } from "../.pi/lib/mod-installation.ts";
import { project, source, main, zip } from "./mod-artifact-fixture.mjs";
import { inputSha256, readBuildRecord } from "../.pi/lib/mod-build.ts";

test("Validation follows the built artifact, not the spelling of Gradle settings", async (t) => {
  const { mod, put, build, check } = project(t);
  build();
  const record = readBuildRecord(mod);
  put("settings.gradle", "rootProject.name = 'workshop'");
  put(
    "build.gradle",
    "version = providers.gradleProperty('releaseVersion').get()",
  );
  put("gradle.properties", "releaseVersion=1.0.0");
  await assert.rejects(check(), /STALE_BUILD/);
  record.inputSha256 = inputSha256(mod);
  const save = (jar) =>
    put("build/record.json", JSON.stringify({ ...record, jar }));
  save(record.jar);
  assert.equal((await check()).modId, "pi_lamp");
  const bytes = fs.readFileSync(join(mod, record.jar));
  const path = "build/libs/My custom name.jar";
  put(path, bytes);
  save(path);
  assert.equal((await check()).jar, join(mod, path));
  for (const bad of [
    "../outside.jar",
    "build/libs/../outside.jar",
    "build/libs/..\\outside.jar",
    "build/libs/sub/file.jar",
    "build/libs/app-sources.jar",
    "build/libs/app-dev.jar",
    "build/libs/app-javadoc.jar",
    null,
  ]) {
    save(bad);
    await assert.rejects(check(), /INVALID_ID_OR_VERSION/);
  }
});

test("Gradle can expand manifest values but the packaged identity must match the build", async (t) => {
  const { mod, put, build, check } = project(t);
  build();
  const record = readBuildRecord(mod);
  put(
    "src/main/resources/META-INF/neoforge.mods.toml",
    source.replace("1.0.0", "${releaseVersion}"),
  );
  record.inputSha256 = inputSha256(mod);
  put("build/record.json", JSON.stringify(record));
  assert.equal((await check()).version, "1.0.0");
  for (const patch of [{ modId: "other_mod" }, { version: "2.0.0" }]) {
    put("build/record.json", JSON.stringify({ ...record, ...patch }));
    await assert.rejects(check(), /INVALID_ID_OR_VERSION/);
  }
});

const header = source.split("[[dependencies.")[0];
const dependency = (id, fields = "") =>
  `\n[[dependencies.pi_lamp]]\nmodId="${id}"\n${fields}\n`;
test("FML defaults and valid additional dependencies do not require a specific template", async (t) => {
  const { build, check } = project(t);
  for (const toml of [
    header,
    header + dependency("minecraft"),
    source.replace('type="required"', ""),
    source.replace("[1.21.1]", "*"),
    source.replace("required", "optional"),
    source + dependency("jei", 'type="optional"\nordering="AFTER"'),
    source +
      dependency("another_mod", 'type="required"\nversionRange="[2.0,)"'),
    header + dependency("minecraft", 'side="SERVER"\nversionRange="[9,)"'),
    header +
      dependency("neoforge", 'type="incompatible"\nversionRange="[100,)"'),
    header + dependency("minecraft", 'type="discouraged"'),
    header +
      dependency("minecraft", 'type="oPTIonal"\nversionRange="[1,1.21.1)"'),
    header + dependency("minecraft", 'versionRange="[1.21.1,1.22) "'),
  ]) {
    build(toml);
    assert.equal((await check()).modId, "pi_lamp");
  }
});
test("Client dependencies respect FML's version compatibility and conflict rules", async (t) => {
  const { build, check } = project(t);
  for (const [id, range] of [
    ["minecraft", "[1.21]"],
    ["neoforge", "[21.0.166]"],
    ["minecraft", "(,1.19],[1.21.1,)"],
  ]) {
    build(header + dependency(id, `versionRange="${range}"`));
    await check();
  }
  for (const fields of [
    'type="optional"\nversionRange="[1.22,)"',
    'type="incompatible"\nversionRange="[1.21.1]"',
    'type="incompatible"\nversionRange="*"',
    'type="maybe"',
    'side="server"',
    'ordering="FIRST"',
    'versionRange="[]"',
    'versionRange="(,)"',
    'versionRange="[1.21.1,1.21.1]"',
    'versionRange="[1,2],[1.5,3]"',
    'versionRange="[1.22,1.20]"',
    'versionRange="[1.21"',
  ]) {
    build(header + dependency("minecraft", fields));
    await assert.rejects(check(), /INVALID_DEPENDENCY/);
  }
});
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
    source.replace("[1.21.1]", "[1,1.21)"),
    source.replace("minecraft", "neoforge"),
    source.replace("required", "incompatible"),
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
  apply({ ...a, runId: "newer" });
  const receipt = join(
    cwd,
    ".gamer-agent-" + createHash("sha256").update(mod).digest("hex") + ".json",
  );
  assert.equal(JSON.parse(fs.readFileSync(receipt)).runId, "newer");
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
test("A validated JAR needs no client run, but its latest known failure prevents installation", async (t) => {
  const { cwd, mod, build, check, put } = project(t);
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
  const first = await install();
  assert.equal(first.details.ok, true, first.content[0].text);
  assert.equal(first.details.runId, undefined);
  const file = join(profile.gameDir, "mods", "pi_lamp-1.0.0.jar");
  assert.deepEqual(fs.readFileSync(file), fs.readFileSync((await check()).jar));
  assert(!fs.existsSync(join(mod, ".preview")));
  assert((await run("install_mod", { action: "uninstall" })).details.ok);
  const { jarSha256: sha256 } = await check();
  const record = (n, status, hash = sha256) => {
    const runId = "20261215T171532773Z-0000000" + n;
    put(
      ".preview/test-runs/" + runId + "/verdict.json",
      JSON.stringify({ runId, sha256: hash, status, reason: "bad recipe" }),
    );
    return runId;
  };
  record(1, "FAIL");
  record(2, "PASS", "0".repeat(64));
  const failed = await install();
  assert.equal(failed.details.reason, "TEST_FAILED");
  assert.match(failed.content[0].text, /bad recipe/);
  assert(!fs.existsSync(file));
  const passed = record(3, "PASS");
  assert.equal((await install()).details.runId, passed);
  record(4, "FAIL");
  assert.equal((await install()).details.ok, false);
  assert((await run("install_mod", { action: "uninstall" })).details.ok);
  build(source + "\n");
  assert.equal((await install()).details.ok, true);
  put("src/changed.java", "changed");
  assert.equal((await install()).details.ok, false);
  profiles({});
  assert.equal((await install()).details.ok, false);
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
