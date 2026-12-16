import assert from "node:assert/strict";
import test from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  realpathSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  existsSync,
  symlinkSync,
  statSync,
} from "node:fs";
import {
  checkGamePaths,
  setGameDir,
  ensureGameDir,
  activateBinding,
  statePath,
  readState,
  writeState,
  defaultLauncherRoot,
} from "../.pi/lib/game-paths.ts";

const json = (path, data) => writeFileSync(path, JSON.stringify(data));
const primary = "launcher_profiles.json",
  store = "launcher_profiles_microsoft_store.json";
const target = "neoforge-21.1.268",
  base = "1.21.1";
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "mc-paths-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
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
test("platform defaults", () => {
  assert.equal(
    defaultLauncherRoot("darwin", "home"),
    join("home", "Library", "Application Support", "minecraft"),
  );
  assert.equal(
    defaultLauncherRoot("win32", "home", "app"),
    join("app", ".minecraft"),
  );
});
test("plan before creation, activate once and invalidate changed targets", (t) => {
  const { cwd, root, profiles, profile } = fixture(t);
  writeState(cwd, { extra: 123 });
  const p = setGameDir(cwd, { path: root });
  assert.equal(p.phase, "planned");
  assert.equal(existsSync(p.gameDir), false);
  assert.deepEqual(checkGamePaths(cwd), p);
  mkdirSync(p.gameDir);
  assert.throws(() => checkGamePaths(cwd));
  const entries = {
    player: profile,
    [p.profileKey]: { ...profile, gameDir: p.gameDir },
  };
  profiles(entries);
  assert.throws(
    () => activateBinding(cwd, { ...p, launcherRoot: cwd }),
    /BINDING_CHANGED/,
  );
  const a = activateBinding(cwd, p);
  assert.equal(a.phase, "actual");
  writeState(cwd, { runtime: { ready: true } });
  const before = statSync(statePath(cwd)).ino;
  entries[p.profileKey].name = "new";
  profiles(entries);
  assert.deepEqual(ensureGameDir(cwd), a);
  assert.equal(statSync(statePath(cwd)).ino, before);
  profiles({ player: profile });
  assert.throws(() => checkGamePaths(cwd));
  assert.ok(readState(cwd).runtime);
  assert.throws(() => ensureGameDir(cwd));
  assert.equal(readState(cwd).runtime, undefined);
  assert.equal(readState(cwd).extra, 123);
});
test("dual sources, conflicts and failed manual selection preserve state", (t) => {
  const { cwd, root, profiles, profile, choose } = fixture(t);
  profiles({ player: profile }, store);
  assert.equal(choose().managed, false);
  const original = () => readFileSync(statePath(cwd), "utf8");
  const saved = original();
  profiles({ player: { ...profile, lastVersionId: base } }, store);
  assert.throws(() => choose());
  assert.throws(() => setGameDir(cwd, { path: cwd }));
  writeFileSync(join(root, store), "{");
  assert.throws(() => choose());
  assert.equal(original(), saved);
});
test("junction aliases and redirected mods cannot share the target", (t) => {
  const { cwd, profiles, profile, choose } = fixture(t);
  choose();
  const alias = join(cwd, "alias");
  symlinkSync(profile.gameDir, alias, "junction");
  profiles({ player: profile, second: { gameDir: alias } });
  assert.throws(() => checkGamePaths(cwd));
  profiles({ player: profile });
  symlinkSync(cwd, join(profile.gameDir, "mods"), "junction");
  assert.throws(() => choose());
});
test("version inheritance, argument conflicts, aliases and corrupt client", (t) => {
  const { root, profiles, profile, choose, version, child, jar } = fixture(t);
  profiles({ player: { ...profile, lastVersionId: "latest-release" } });
  assert.throws(() => choose());
  json(join(root, "versions", "version_manifest_v2.json"), {
    latest: { release: target },
  });
  choose();
  for (const patch of [
    { inheritsFrom: target },
    { inheritsFrom: "missing" },
    {
      arguments: { game: [...child.arguments.game, "--fml.mcVersion", "1.21"] },
    },
    { jar: "other" },
  ]) {
    version(target, { ...child, ...patch });
    assert.throws(() => choose());
  }
  version(target, child);
  writeFileSync(jar, "bad");
  assert.throws(() => choose());
});
test("profile conflict diagnostics use a safe subset and explicit source can disambiguate", (t) => {
  const { root, profiles, profile, choose, cwd } = fixture(t);
  const dir = join(cwd, "other");
  mkdirSync(dir);
  profiles(
    {
      player: {
        ...profile,
        type: "custom",
        name: "X",
        token: "secret",
        gameDir: dir,
      },
    },
    store,
  );
  assert.throws(
    () => choose(),
    (error) => {
      assert.doesNotMatch(JSON.stringify(error.profiles), /secret/);
      assert.equal(error.profiles[1].type, "custom");
      assert.equal(error.profiles[1].loader, "21.1.268");
      return error.message === "PROFILE_CONFLICT";
    },
  );
  assert.equal(
    choose({ profileFile: store }).gameDir,
    realpathSync.native(dir),
  );
  assert.equal(
    setGameDir(cwd, { path: join(root, primary), profileKey: "player" })
      .gameDir,
    realpathSync.native(profile.gameDir),
  );
});
test("alias re-targeting, launcher key collisions and panel edits stop reuse", (t) => {
  const { cwd, root, profiles, profile, choose } = fixture(t);
  const alias = join(cwd, "alias"),
    other = join(cwd, "other");
  mkdirSync(other);
  symlinkSync(profile.gameDir, alias, "junction");
  profiles({
    player: { ...profile, gameDir: alias },
    "gamer-agent-neoforge-1211": { ...profile, gameDir: other },
  });
  assert.throws(() => setGameDir(cwd, { path: root }), /PROFILE_KEY_TAKEN/);
  choose();
  rmSync(alias);
  symlinkSync(other, alias, "junction");
  assert.throws(() => checkGamePaths(cwd));
  writeState(cwd, { gameDir: root });
  assert.throws(() => checkGamePaths(cwd), /INVALID_BINDING/);
});
test("store-only launcher does not accept an unrelated existing target or corrupt state", (t) => {
  const { cwd, root, profiles } = fixture(t);
  profiles({}, store);
  rmSync(join(root, primary));
  const path = join(root, "gamer-agent-1.21.1");
  mkdirSync(path);
  assert.throws(() => setGameDir(cwd, { path: root }), /INSTANCE_OCCUPIED/);
  rmSync(path, { recursive: true });
  assert.equal(setGameDir(cwd, { path: root }).profileFile, store);
  writeFileSync(statePath(cwd), "{");
  assert.throws(() => ensureGameDir(cwd), /INVALID_WORKSPACE_STATE/);
  assert.equal(readFileSync(statePath(cwd), "utf8"), "{");
});

test("empty profile source must not bypass source checks", (t) => {
  const { cwd, root } = fixture(t);
  assert.throws(
    () => setGameDir(cwd, { path: root, profileFile: "" }),
    /INVALID_SOURCE/,
  );
});
test("changed profile key selection cannot silently mask a damaged local binding", (t) => {
  const { cwd, choose } = fixture(t);
  const b = choose();
  const { managed, ...missing } = b;
  writeState(cwd, { binding: missing });
  assert.throws(() => checkGamePaths(cwd), /INVALID_BINDING/);
});
