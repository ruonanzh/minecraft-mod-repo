import assert from "node:assert/strict";
import test from "node:test";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { createHash } from "node:crypto";
import { registerHooks } from "node:module";
import {
  realpathSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  rmdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  symlinkSync,
  statSync,
  utimesSync,
  readdirSync,
} from "node:fs";
import {
  checkGamePaths,
  checkGamePathsWithVersion,
  pathResult,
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
    assetIndex: { id: "17" },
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
test("discovery restores an external instance without changing launcher files or the recorded selection", (t) => {
  const { cwd, root, profile, profiles } = fixture(t);
  const key = "gamer-agent-neoforge-1211";
  profiles({});
  profiles({ [key]: { ...profile, name: "Renamed" } }, store);
  const file = join(root, store);
  const original = readFileSync(file);
  const restored = ensureGameDir(cwd, () => root);
  assert.equal(restored.phase, "actual");
  assert.equal(restored.managed, true);
  assert.equal(restored.profileFile, store);
  const text = pathResult(() => checkGamePaths(cwd)).content[0].text;
  assert.match(
    text,
    /Launcher profile name "Renamed"\nProfile key "gamer-agent-neoforge-1211"/,
  );
  assert.doesNotMatch(text, /hidden/);
  assert.equal(restored.gameDir, realpathSync.native(profile.gameDir));
  assert.deepEqual(checkGamePaths(cwd), restored);
  assert.deepEqual(
    ensureGameDir(cwd, () => assert.fail("already bound")),
    restored,
  );
  assert.deepEqual(readFileSync(file), original);
  assert.equal(existsSync(restored.modInstallDir), false);
  rmSync(statePath(cwd));
  assert.deepEqual(
    ensureGameDir(cwd, () => root),
    restored,
  );
});

test("discovery validates reserved profiles and never chooses by display name", (t) => {
  const { cwd, root, profile, profiles, child, version } = fixture(t);
  const key = "gamer-agent-neoforge-1211";
  const discover = () => ensureGameDir(cwd, () => root);
  const reject = (reason) => {
    assert.throws(discover, reason);
    assert.equal(existsSync(statePath(cwd)), false);
  };
  profiles({ [key]: { ...profile, lastVersionId: base } });
  reject(/INCOMPATIBLE_VERSION/);
  profiles({ [key]: { ...profile, gameDir: join(root, "absent") } });
  reject(/INVALID_DIRECTORY/);
  profiles({ [key]: profile, other: profile });
  reject(/SHARED_INSTANCE/);
  profiles({ [key]: profile });
  profiles({ [key]: { ...profile, gameDir: cwd } }, store);
  reject(/PROFILE_CONFLICT/);
  profiles({}, store);
  version(target, { ...child, inheritsFrom: "wrong" });
  reject(/INVALID_PARENT/);
  profiles({ player: { ...profile, name: "Gamer Agent 1.21.1 - NeoForge" } });
  assert.equal(discover().phase, "planned");
});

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
test("path results identify the verified paths and the action needed for an unbound or stale instance", (t) => {
  const { cwd, root, profile, profiles, choose } = fixture(t);
  const unbound = pathResult(() => checkGamePaths(cwd));
  assert.equal(unbound.details.reason, "NO_BINDING");
  assert.match(unbound.content[0].text, /NEXT: Run try_set_game_dir/);
  const noDefault = pathResult(() => {
    defaultLauncherRoot("unsupported");
    assert.fail("Unexpected default launcher root");
  });
  assert.equal(noDefault.details.reason, "NO_DEFAULT_ROOT");
  assert.match(
    noDefault.content[0].text,
    /NEXT: Check .*ask for the launcher root/,
  );

  const selected = choose();
  const { text } = pathResult(() => checkGamePaths(cwd)).content[0];
  assert.match(text, /^PASS: actual instance\./);
  assert.match(text, /^Minecraft Java Edition 1\.21\.1$/m);
  assert.equal(
    JSON.parse(text.match(/^Launcher root (.+)$/m)[1]),
    selected.launcherRoot,
  );
  assert.doesNotMatch(text, /NEXT:/);

  profiles({ player: profile, shared: profile });
  const shared = pathResult(() => checkGamePaths(cwd));
  assert.equal(shared.details.reason, "SHARED_INSTANCE");
  assert.match(
    shared.content[0].text,
    /NEXT: Check which profiles share.*Explain.*independent instance/,
  );

  profiles({ player: profile });
  rmdirSync(profile.gameDir);
  const stale = pathResult(() => checkGamePaths(cwd));
  assert.equal(stale.details.reason, "INVALID_DIRECTORY");
  assert.match(
    stale.content[0].text,
    /NEXT: Compare the recorded path.*Explain any mismatch/,
  );
  assert.equal(readState(cwd).binding.launcherRoot, realpathSync.native(root));
});

test("path and runtime checks direct the player to repair missing game files", async (t) => {
  const { cwd, root, choose, jar } = fixture(t);
  const { runRuntime } = await import("../.pi/lib/runtime.ts");
  const binding = choose();
  const state = readFileSync(statePath(cwd));
  const manifest = join(root, "versions", base, base + ".json");
  const next =
    "NEXT: Check the reported file and launcher root. If the game is missing or damaged, explain the problem and ask the player to install or repair Minecraft Java Edition 1.21.1 in Minecraft Launcher. Wait for the player, then retry the path check.";
  const fetch = t.mock.method(globalThis, "fetch", () =>
    assert.fail("Runtime requested a download with a missing launcher file"),
  );
  for (const [file, reason] of [
    [jar, "INVALID_CLIENT"],
    [manifest, "INVALID_VERSION"],
  ]) {
    const data = readFileSync(file);
    rmSync(file);
    const path = pathResult(() => checkGamePaths(cwd));
    assert.equal(path.details.ok, false);
    const pathLines = path.content[0].text.split("\n");
    assert.equal(pathLines[0], "FAIL: " + reason);
    const reportedFile = join(binding.launcherRoot, relative(root, file));
    assert.equal(JSON.parse(pathLines[1]), reportedFile);
    assert.equal(pathLines.at(-1), next);
    {
      for (const install of [false, true]) {
        const result = await runRuntime(cwd, install);
        assert.equal(result.details.ok, false);
        const lines = result.content[0].text.split("\n");
        assert.ok(lines[0].startsWith("FAIL: " + reason + " "));
        assert.match(
          lines[0],
          /Vanilla game files are missing or inconsistent/,
        );
        const reportedPath = lines[0].slice(lines[0].indexOf('"'));
        assert.equal(JSON.parse(reportedPath), reportedFile);
        assert.equal(lines.at(-1), next);
      }
    }
    writeFileSync(file, data);
  }
  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual(readFileSync(statePath(cwd)), state);
});
test("Client build preparation records only completed work for the bound instance", async (t) => {
  const { cwd, root, choose } = fixture(t);
  const { buildNeoFormArtifacts, launcherGameInputs } =
    await import("../.pi/lib/launcher-game.ts");
  const buildRuntime = new URL(
    "../.pi/lib/build-runtime.ts?fixture",
    import.meta.url,
  );
  const modBuild = new URL("../.pi/lib/mod-build.ts", import.meta.url);
  const mockKey = "client-fixture-gradle";
  const shim =
    "data:text/javascript," +
    encodeURIComponent(`
    export { inputSha256, readBuildIdentity } from ${JSON.stringify(modBuild.href)};
    export const runGradle = (...args) => globalThis[Symbol.for(${JSON.stringify(mockKey)})](...args);
  `);
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (
        context.parentURL === buildRuntime.href &&
        specifier.endsWith("/mod-build.ts")
      )
        return { url: shim, shortCircuit: true };
      return next(specifier, context);
    },
  });
  const { buildReadinessMissing, prepareBuild, checkedBuild } = await import(
    buildRuntime.href
  ).finally(() => hooks.deregister());
  const buildRoot = join(cwd, "cache"),
    gradleHome = join(buildRoot, "gradle-home");
  choose();
  const { binding, launcherVersion } = checkGamePathsWithVersion(cwd);
  const paths = {
    buildRoot,
    bootstrap: join(buildRoot, "bootstrap"),
    gradleHome,
    binding,
    javaHome: cwd,
    launcherGame: launcherGameInputs(binding.launcherRoot, launcherVersion),
  };
  const dependency = join(gradleHome, "test-runtime.jar");
  const metadata = join(
    gradleHome,
    "caches/modules-2/metadata-2.107/module-metadata.bin",
  );
  const candidate = "com/example/lib/1/lib-1.jar";
  const lib = {
    path: candidate,
    size: 3,
    sha1: createHash("sha1").update("lib").digest("hex"),
  };
  paths.launcherGame.manifest.libraries = [{ downloads: { artifact: lib } }];
  const artifacts = buildNeoFormArtifacts(paths.launcherGame, gradleHome);
  const artifact = artifacts.find((file) => file.endsWith("_server.jar"));
  const partial = artifact + ".0.123.dltmp";
  const receiptCount = () =>
    readdirSync(buildRoot).filter((name) => name.startsWith("client-prepared-"))
      .length;
  const hasPreparation = async (current = paths) =>
    !(await buildReadinessMissing(cwd, current)).includes(
      "Client build preparation",
    );
  const write = (file, bytes) => {
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, bytes);
  };
  const controller = new AbortController();
  let code = 1,
    abort = false,
    leavePartial = false;
  const key = Symbol.for(mockKey);
  t.after(() => delete globalThis[key]);
  write(join(root, "libraries", candidate), "lib");
  let lastRepository;
  let output = "";
  globalThis[key] = async (_paths, project, tasks) => {
    lastRepository = join(project, ".maven");
    assert.equal(readFileSync(join(lastRepository, candidate), "utf8"), "lib");
    assert.deepEqual(
      tasks.filter((arg) => arg !== "--info"),
      [
        "-Dmaven.repo.local=" + lastRepository,
        "--no-build-cache",
        "jar",
        "recordCompileClasspath",
      ],
    );
    const modules = join(
      gradleHome,
      "caches/modules-2/files-2.1/net.neoforged",
    );
    write(
      join(modules, "neoforge/21.1.268/hash/neoforge-21.1.268-userdev.jar"),
      "dev",
    );
    write(
      join(modules, "moddev-gradle/2.0.150/hash/moddev-gradle-2.0.150.jar"),
      "plugin",
    );
    write(join(project, "build/libs/probe.jar"), "helper");
    write(dependency, "valid");
    write(metadata, "metadata");
    for (const file of artifacts)
      if (!leavePartial || file !== artifact) write(file, "artifact");
    write(partial, "partial");
    const mapped = join(project, "build/moddev/artifacts/neoforge.jar");
    write(mapped, "mapped");
    write(
      join(project, "build/compile-classpath.txt"),
      [mapped, dependency, ""].join("\n"),
    );
    if (abort) controller.abort();
    return { code, stdout: output, stderr: "" };
  };
  assert.equal(await hasPreparation(), false);
  await assert.rejects(prepareBuild(cwd, paths), /BUILD_PREPARATION_FAILED/);
  assert.throws(() => statSync(lastRepository), { code: "ENOENT" });
  assert.equal(receiptCount(), 0);
  code = 0;
  abort = true;
  await assert.rejects(prepareBuild(cwd, paths, controller.signal), {
    name: "AbortError",
  });
  assert.equal(await hasPreparation(), false);
  assert.equal(receiptCount(), 0);

  abort = false;
  leavePartial = true;
  rmSync(artifact);
  await assert.rejects(prepareBuild(cwd, paths), /RUNTIME_INCOMPLETE/);
  assert.equal(await hasPreparation(), false);
  assert.equal(receiptCount(), 0);
  leavePartial = false;
  const sources = [];
  const report = { record: (...entry) => sources.push(entry) };
  await prepareBuild(cwd, paths, undefined, report);
  // A staged file alone does not establish that Gradle actually used it.
  assert.deepEqual(sources, [["Gradle-managed dependencies", "unknown"]]);
  // No Linux-only files required for the client.
  assert.deepEqual(await buildReadinessMissing(cwd, paths), []);
  assert.throws(() => statSync(lastRepository), { code: "ENOENT" });
  assert.equal(receiptCount(), 1);
  assert.equal(await hasPreparation(), true);
  write(join(cwd, "release"), "21");
  const { classpath } = await checkedBuild(cwd, paths);
  assert.deepEqual(
    classpath?.map((file) => readFileSync(file, "utf8")),
    ["mapped", "valid"],
  );
  rmSync(classpath[0]);
  assert.equal(await hasPreparation(), false);
  await prepareBuild(cwd, paths);
  assert.equal(await hasPreparation(), true);
  const probeJar = join(
    buildRoot,
    readdirSync(buildRoot).find(
      (f) => f.startsWith("probe-") && f.endsWith(".jar"),
    ),
  );
  write(probeJar, "broken");
  assert.equal(await hasPreparation(), false);
  write(probeJar, "helper");
  rmSync(partial);
  assert.equal(await hasPreparation(), true);
  const beforeTouch = statSync(artifact);
  utimesSync(
    artifact,
    beforeTouch.atime,
    new Date(beforeTouch.mtimeMs + 1_000),
  );
  assert.notEqual(statSync(artifact).mtimeMs, beforeTouch.mtimeMs);
  assert.equal(await hasPreparation(), true);
  write(artifact, "modified");
  assert.equal(statSync(artifact).size, beforeTouch.size);
  assert.equal(await hasPreparation(), false);
  write(artifact, "artifact");
  assert.equal(await hasPreparation(), true);
  const receipt = join(
    buildRoot,
    readdirSync(buildRoot).find((name) => name.startsWith("client-prepared-")),
  );
  const recorded = readFileSync(receipt);
  const forged = JSON.parse(recorded);
  const outside = join(buildRoot, "outside.jar");
  write(outside, "outside");
  const { size, mtimeMs, ctimeMs } = statSync(outside);
  forged.dependencies[0] = {
    path: ["caches", "..", "..", "outside.jar"].join(sep),
    size,
    mtimeMs,
    ctimeMs,
  };
  json(receipt, forged);
  assert.equal(await hasPreparation(), false);
  writeFileSync(receipt, recorded);
  assert.equal(
    await hasPreparation({
      ...paths,
      binding: setGameDir(cwd, { path: root }),
    }),
    false,
  );
  choose();
  write(dependency, "wrong");
  assert.equal(await hasPreparation(), false);
  const matched =
    "Found locally available resource with matching checksum: [https://repo.example/" +
    candidate +
    ", /project/.maven/" +
    candidate +
    "]";
  output = [
    matched,
    matched,
    // A second repository may match the very same JAR in Gradle's own cache.
    "Found locally available resource with matching checksum: [https://other.example/" +
      candidate +
      ", /gradle/caches/modules-2/files-2.1/com.example/lib/1/digest/lib-1.jar]",
    "Found locally available resource with matching checksum: [https://repo.example/a.pom, /local/a.pom]",
    "Downloading https://repo.example/b.jar to /tmp/download",
    "  DL    file:///local/client.jar",
    "  DL    https://piston-data.mojang.com/v1/objects/abc/server.jar",
  ].join("\n");
  sources.length = 0;
  await prepareBuild(cwd, paths, undefined, report);
  assert.deepEqual(sources, [
    ["Gradle dependencies", "local", 1],
    ["Gradle dependencies and metadata", "download"],
    ["Minecraft server JAR", "download"],
  ]);
  assert.equal(receiptCount(), 1);
  assert.equal(await hasPreparation(), true);
  rmSync(artifact);
  assert.equal(await hasPreparation(), false);
  await prepareBuild(cwd, paths);
  rmSync(metadata);
  assert.equal(await hasPreparation(), false);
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
