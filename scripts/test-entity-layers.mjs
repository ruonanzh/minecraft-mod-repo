import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  checkGamePathsWithVersion,
  ensureGameDir,
  setGameDir,
} from "../.pi/lib/game-paths.ts";
import {
  buildNeoFormArtifacts,
  launcherGameInputs,
} from "../.pi/lib/launcher-game.ts";
import { layout, resolveJava } from "../.pi/lib/runtime-java.ts";
import { runtimeRoot } from "../.pi/lib/runtime-layout.ts";
import { entityLayers, entityLayerData } from "../.pi/lib/entity-layers.ts";

function put(file, data) {
  fs.mkdirSync(dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
}

function workspace(t) {
  const cwd = fs.mkdtempSync(join(tmpdir(), "entity layers "));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  return cwd;
}

function useHome(t, dir) {
  const key = process.platform === "win32" ? "USERPROFILE" : "HOME";
  const old = process.env[key];
  process.env[key] = dir;
  t.after(() => {
    if (old === undefined) delete process.env[key];
    else process.env[key] = old;
  });
}

const face = [
  [0, 0, 0, 0, 0, 0, 0, -1],
  [0, 1, 0, 0, 1, 0, 0, -1],
  [1, 1, 0, 1, 1, 0, 0, -1],
  [1, 0, 0, 1, 0, 0, 0, -1],
];
const sample = { "minecraft:pig#main": [["/nose", 0, face]] };

test("cached layers load offline and require the matching launcher client", async (t) => {
  const cwd = workspace(t);
  useHome(t, cwd);
  const launcher = join(cwd, "launcher");
  const version = join(launcher, "versions/1.21.1/1.21.1");
  const client = Buffer.from("local test client");
  const sha1 = createHash("sha1").update(client).digest("hex");
  put(join(launcher, "launcher_profiles.json"), '{"profiles":{}}');
  put(version + ".jar", client);
  put(
    version + ".json",
    JSON.stringify({
      id: "1.21.1",
      assetIndex: { id: "17" },
      downloads: { client: { sha1, size: client.length } },
    }),
  );
  setGameDir(cwd, { path: launcher });
  const file = join(runtimeRoot(), "entity-layers", sha1 + ".json");
  put(file, JSON.stringify(sample));
  assert.deepEqual(await entityLayers(cwd), sample);
  await assert.rejects(entityLayerData(cwd), /INVALID_CLIENT/);
  assert.deepEqual(await entityLayers(cwd), sample);
  const bones = {
    "minecraft:pig#main": [
      {
        name: "root",
        path: "/",
        parent: null,
        pivot: [0, 0, 0],
        rotation: [0, 0, 0],
        cubes: 0,
      },
      {
        name: "nose",
        path: "/nose",
        parent: "/",
        pivot: [1, 2, 3],
        rotation: [10, 20, 30],
        cubes: 1,
      },
    ],
  };
  put(file, JSON.stringify({ layers: sample, bones }));
  assert.deepEqual(await entityLayerData(cwd), { layers: sample, bones });
  assert.deepEqual(await entityLayers(cwd), sample);
  put(
    file,
    JSON.stringify({
      layers: sample,
      bones: { "minecraft:pig#main": "broken" },
    }),
  );
  await assert.rejects(entityLayerData(cwd), /INVALID_CLIENT/);
  assert.deepEqual(await entityLayers(cwd), sample);
  await assert.rejects(entityLayers(cwd, AbortSignal.abort()), {
    name: "AbortError",
  });
  for (const invalid of [
    "{",
    "{}",
    '{"minecraft:pig#main":null}',
    '{"minecraft:pig#main":[null]}',
    JSON.stringify({ "minecraft:pig#main": [["/nose", 0, face.slice(0, 3)]] }),
  ]) {
    put(file, invalid);
    await assert.rejects(entityLayers(cwd), /INVALID_CLIENT/);
  }
  put(file, JSON.stringify(sample));
  fs.unlinkSync(version + ".jar");
  await assert.rejects(entityLayers(cwd), /INVALID_CLIENT/);
});

test(
  "the local vanilla client upgrades a geometry cache with bones, UVs and empty parts",
  {
    skip: !process.env.MC_ENTITY_LAUNCHER,
  },
  async (t) => {
    const cwd = workspace(t);
    const root = process.env.MC_ENTITY_LAUNCHER;
    ensureGameDir(cwd, () => root);
    const { launcherVersion } = checkGamePathsWithVersion(cwd);
    const game = launcherGameInputs(root, launcherVersion);
    const mapping = () => buildNeoFormArtifacts(game, layout().gradleHome)[2];
    const original = mapping();
    const { javaHome } = await resolveJava(root, true, false);
    const oldJava = process.env.JAVA_HOME;
    process.env.JAVA_HOME = javaHome;
    t.after(() => {
      if (oldJava === undefined) delete process.env.JAVA_HOME;
      else process.env.JAVA_HOME = oldJava;
    });
    useHome(t, cwd);
    assert.notEqual(mapping(), original);
    const file = join(
      runtimeRoot(),
      "entity-layers",
      game.clientSha1 + ".json",
    );
    put(mapping(), fs.readFileSync(original));
    put(file, JSON.stringify(sample));
    assert.deepEqual(await entityLayers(cwd), sample);
    const start = performance.now();
    const { layers: data, bones } = await entityLayerData(cwd);
    const cold = performance.now() - start;
    const wolf = data["minecraft:wolf#main"];
    assert.equal(wolf.length, 11);
    assert(wolf.some(([part]) => part.includes("tail")));
    assert(wolf.every(([, , vertices]) => vertices.length === 24));
    assert(data["minecraft:cat#collar"].length);
    assert.deepEqual(Object.keys(bones).sort(), Object.keys(data).sort());
    const rig = bones["minecraft:wolf#main"];
    assert.equal(rig[0].path, "/");
    assert.equal(rig[0].parent, null);
    assert.deepEqual(
      rig.find((b) => b.path === "/tail"),
      {
        path: "/tail",
        parent: "/",
        name: "tail",
        pivot: [-1, 12, 8],
        rotation: [36, 0, 0],
        cubes: 0,
      },
    );
    const tail = rig.find((b) => b.path === "/tail/real_tail");
    assert.equal(tail.parent, "/tail");
    assert.equal(tail.cubes, 1);
    assert.deepEqual(tail.pivot, [0, 0, 0]);
    assert.equal(
      bones["minecraft:piglin#main"].find((b) => b.path === "/hat").cubes,
      0,
    );
    for (const [id, parts] of Object.entries(bones)) {
      assert.equal(
        parts.reduce((n, part) => n + part.cubes, 0),
        data[id].length,
      );
    }
    const head = wolf.find(
      ([part, index]) => part.endsWith("/real_head") && index === 0,
    );
    const uv = head[2].map((v) => [v[3] * 64, v[4] * 32]);
    assert.deepEqual(uv.slice(0, 4), [
      [10, 0],
      [4, 0],
      [4, 4],
      [10, 4],
    ]);
    const written = fs.statSync(file).mtimeMs;
    fs.unlinkSync(mapping());
    const repeat = performance.now();
    const cached = await entityLayers(cwd);
    t.diagnostic(
      Object.keys(data).length +
        " layers, " +
        cold.toFixed(0) +
        " ms cold, " +
        (performance.now() - repeat).toFixed(0) +
        " ms cached",
    );
    assert.deepEqual(cached, data);
    assert.deepEqual((await entityLayerData(cwd)).bones, bones);
    assert.equal(fs.statSync(file).mtimeMs, written);
  },
);
