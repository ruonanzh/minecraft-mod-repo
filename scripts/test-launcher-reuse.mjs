import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  checkLauncherGameFiles,
  configureLauncherGradle,
  LauncherGameIssue,
  launcherNeoFormHome,
} from "../.pi/lib/launcher-game.ts";
import { runGradle } from "../.pi/lib/mod-build.ts";
import { candidates, java21, layout } from "../.pi/lib/runtime-java.ts";

const versionRel = "versions/1.21.1/1.21.1";
const versionCache = "artifacts/minecraft_1.21.1_version_manifest.json";
const clientCache = "artifacts/minecraft_1.21.1_client.1.jar";

function workspace(t) {
  const path = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-launcher-")));
  t.after(() =>
    fs.rmSync(path, { recursive: true, force: true, maxRetries: 4 }),
  );
  return path;
}

function write(file, value) {
  fs.mkdirSync(dirname(file), { recursive: true });
  fs.writeFileSync(file, value);
  return file;
}

function pin(bytes) {
  return {
    size: Buffer.byteLength(bytes),
    sha1: createHash("sha1").update(bytes).digest("hex"),
  };
}

function fixture(root, jar = "client 1.21.1") {
  const bytes = "one original asset";
  const { size, sha1: hash } = pin(bytes);
  const index = JSON.stringify({
    objects: { "minecraft/original": { hash, size } },
  });
  const expected = { client: pin(jar), index: { id: "17", ...pin(index) } };
  const manifest = JSON.stringify({
    id: "1.21.1",
    libraries: [],
    assetIndex: expected.index,
    downloads: {
      client: { ...expected.client, url: "https://example.invalid/client.jar" },
      server: {
        size: 51627615,
        sha1: "59353fb40c36d304f2035d51e7d6e6baa98dc05c",
      },
      client_mappings: {
        size: 9598610,
        sha1: "2244b6f072256667bcd9a73df124d6c58de77992",
      },
      server_mappings: {
        size: 7456063,
        sha1: "03f8985492bda0afc0898465341eb0acef35f570",
      },
    },
  });
  return {
    root,
    expected,
    client: write(join(root, versionRel + ".jar"), jar),
    version: write(join(root, versionRel + ".json"), manifest),
    index: write(join(root, "assets/indexes/17.json"), index),
    object: write(join(root, "assets/objects", hash.slice(0, 2), hash), bytes),
  };
}

test("Missing or same-size damaged launcher files fail locally", async (t) => {
  const f = fixture(workspace(t));
  t.mock.method(globalThis, "fetch", () =>
    assert.fail("Launcher content requested over the network"),
  );
  const check = () =>
    checkLauncherGameFiles(f.root, undefined, f.expected.client);
  assert.equal((await check()).assetIndex, f.index);
  for (const file of [f.client, f.index, f.object]) {
    const valid = fs.readFileSync(file);
    fs.unlinkSync(file);
    const issue = (reason) => (err) =>
      err instanceof LauncherGameIssue &&
      err.file === file &&
      err.reason === reason;
    await assert.rejects(check, issue("missing"));
    const corrupt = Buffer.from(valid);
    corrupt[0] ^= 1;
    fs.writeFileSync(file, corrupt);
    await assert.rejects(check, issue("mismatch"));
    fs.writeFileSync(file, valid);
    assert.equal((await check()).clientJar, f.client);
  }
});

test("Same Gradle home isolates bindings and ignores an old network version manifest", async (t) => {
  const temp = workspace(t);
  const a = fixture(join(temp, "launcher A"));
  const b = fixture(join(temp, "官方 启动器 B"));
  const gradle = join(temp, "gradle");
  const legacy = write(
    join(gradle, "caches/neoformruntime", versionCache),
    fs.readFileSync(a.version),
  );
  const before = [
    legacy,
    a.version,
    a.client,
    a.index,
    a.object,
    b.version,
    b.client,
    b.index,
    b.object,
  ].map((file) => [file, fs.readFileSync(file), fs.statSync(file).mtimeMs]);
  const prepare = async (f) => {
    const game = await checkLauncherGameFiles(
      f.root,
      undefined,
      f.expected.client,
    );
    const env = await configureLauncherGradle(game, gradle);
    const cachedManifest = JSON.parse(
      fs.readFileSync(join(env.PI_NFRT_HOME, versionCache), "utf8"),
    );
    const [metadata, launcherDir] = fs
      .readFileSync(env.PI_NFRT_LAUNCHER_ARGS.slice(1), "utf8")
      .split("\n");
    assert.equal(
      JSON.parse(launcherDir.slice("--launcher-dir=".length)),
      join(env.PI_NFRT_HOME, "launcher-inputs"),
    );
    const local = JSON.parse(fs.readFileSync(fileURLToPath(metadata), "utf8"));
    assert.deepEqual(
      JSON.parse(fs.readFileSync(fileURLToPath(local.versions[0].url), "utf8")),
      cachedManifest,
    );
    assert.equal(
      cachedManifest.downloads.client.url,
      pathToFileURL(f.client).href,
    );
    assert.match(
      cachedManifest.downloads.server.url,
      /^https:\/\/piston-data\.mojang\.com\//,
    );
    assert.equal(env.PI_NFRT_ASSETS_ROOT, join(f.root, "assets"));
    assert.equal(env.PI_NFRT_ASSET_INDEX, "17");
    assert.ok(!fs.existsSync(join(env.PI_NFRT_HOME, "assets")));
    return { env, game };
  };
  const first = await prepare(a);
  const second = await prepare(b);
  assert.notEqual(first.env.PI_NFRT_HOME, second.env.PI_NFRT_HOME);
  assert.deepEqual((await prepare(a)).env, first.env);
  assert.deepEqual((await prepare(b)).env, second.env);
  for (const [file, bytes, mtime] of before) {
    assert.deepEqual(fs.readFileSync(file), bytes);
    assert.equal(fs.statSync(file).mtimeMs, mtime);
  }

  const cacheFile = write(
    join(first.env.PI_NFRT_HOME, clientCache),
    "wrong bytes",
  );
  await configureLauncherGradle(first.game, gradle);
  assert.ok(!fs.existsSync(cacheFile));
  fs.unlinkSync(a.client);
  await assert.rejects(configureLauncherGradle(first.game, gradle), {
    file: a.client,
    reason: "missing",
  });
});

test(
  "ModDevGradle prepares a client with paths from the selected launcher",
  {
    skip: !process.env.MC_REUSE_LAUNCHER,
  },
  async (t) => {
    const temp = workspace(t);
    const selected = await checkLauncherGameFiles(
      process.env.MC_REUSE_LAUNCHER,
    );
    const project = join(temp, "project");
    fs.cpSync(
      join(import.meta.dirname, "../tools/client-check/acceptance"),
      project,
      { recursive: true },
    );
    const alias = fixture(
      join(temp, "官方 启动器"),
      fs.readFileSync(selected.clientJar),
    );
    const launcherGame = await checkLauncherGameFiles(
      alias.root,
      undefined,
      alias.expected.client,
    );
    const paths = {
      ...layout(),
      ...candidates()
        .filter(Boolean)
        .map((path) => java21(path, true))
        .find(Boolean),
      launcherGame,
    };
    assert.ok(paths.java, "An installed JDK 21 is required");
    const home = launcherNeoFormHome(launcherGame, paths.gradleHome);
    const cacheDir = join(paths.gradleHome, "caches");
    assert.ok(
      relative(cacheDir, home).startsWith("neoformruntime-launcher-") &&
        !relative(cacheDir, home).includes(sep),
    );
    t.after(() =>
      fs.rmSync(home, { recursive: true, force: true, maxRetries: 4 }),
    );
    const init = write(
      join(temp, "test-asset-json.gradle"),
      `
gradle.projectsEvaluated {
    assert System.getenv('CI') == 'minecraft-unchanged-ci'
    rootProject.tasks.named('downloadAssets') {
        assetJsonFile.set(rootProject.layout.buildDirectory.file('moddev/test-assets.json'))
    }
}
`,
    );
    const build = join(project, "build");
    const args = [
      "--offline",
      "--init-script",
      init,
      "classes",
      "prepareClientRun",
    ];
    const env = {
      PI_CHECK_BUILD: build,
      PI_CHECK_GAME: join(temp, "run"),
      CI: "minecraft-unchanged-ci",
    };
    const result = await runGradle(paths, project, args, undefined, env);
    const log = result.stdout + result.stderr;
    assert.equal(result.code, 0, log);
    assert.ok(log.includes(pathToFileURL(alias.client).href), log);
    assert.doesNotMatch(
      log,
      /DL\s+https:\/\/[^\s]+\/(?:client\.jar|17\.json)|resources\.download\.minecraft\.net/,
    );
    const assets = JSON.parse(
      fs.readFileSync(join(build, "moddev/test-assets.json"), "utf8"),
    );
    assert.deepEqual(assets, {
      assets: launcherGame.assetsRoot,
      asset_index: "17",
    });
    const properties = fs.readFileSync(
      join(build, "moddev/minecraft_assets.properties"),
      "utf8",
    );
    assert.match(properties, /^asset_index=17$/m);
    assert.match(properties, /\\u5B98/);
    assert.ok(log.includes("prepareClientRun"));
    assert.ok(!fs.existsSync(join(home, "assets")));
    assert.deepEqual(
      fs.readFileSync(join(home, clientCache)),
      fs.readFileSync(alias.client),
    );
  },
);
