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
import { entityLayers } from "../.pi/lib/entity-layers.ts";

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
  const face = [
    [0, 0, 0, 0, 0, 0, 0, -1],
    [0, 1, 0, 0, 1, 0, 0, -1],
    [1, 1, 0, 1, 1, 0, 0, -1],
    [1, 0, 0, 1, 0, 0, 0, -1],
  ];
  const sample = { "minecraft:pig#main": [["/nose", 0, face]] };
  put(file, JSON.stringify(sample));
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
  "the local vanilla client supplies named parts, UVs and a reusable cache",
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
    put(file, "{");
    const start = performance.now();
    const data = await entityLayers(cwd);
    const cold = performance.now() - start;
    const wolf = data["minecraft:wolf#main"];
    assert.equal(wolf.length, 11);
    assert(wolf.some(([part]) => part.includes("tail")));
    assert(wolf.every(([, , vertices]) => vertices.length === 24));
    assert(data["minecraft:cat#collar"].length);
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
    assert.equal(fs.statSync(file).mtimeMs, written);
  },
);
