import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { NbtFile, Structure } from "../vendor/structure/lodestone.mjs";

const tools = resolve(import.meta.dirname, "../tools/structure");
const run = (tool, ...args) =>
  execFileSync(process.execPath, [join(tools, tool), ...args], {
    encoding: "utf8",
    stdio: "pipe",
  });

function recipe(t, result) {
  const dir = mkdtempSync(join(tmpdir(), "preview terrain "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "snow_slope.mjs");
  writeFileSync(file, `
    export default function (api) {
      const structure = api.createStructure([3, 4, 3]);
      api.setBlock(structure, [1, 0, 1], "stone");
      ${result}
    }
  `);
  return file;
}

test("ordinary recipes keep their output bytes, automatic name and summary", (t) => {
  const file = recipe(t, "return { structure };");
  const output = JSON.parse(run("run-build.mjs", file, "--json"));
  const expected = new Structure([3, 4, 3]);
  expected.addBlock([1, 0, 1], "minecraft:stone");
  assert.equal(output.name, "snow-slope");
  assert.ok(!("terrain" in output));
  assert.deepEqual(readFileSync(output.nbtPath), Buffer.from(expected.writeNbt({ dataVersion: 3955 })));
  assert.doesNotMatch(run("run-build.mjs", file), /Preview terrain/);
});

test("a preview snapshot keeps its origin and cannot name a real world", (t) => {
  const file = recipe(t, `
    return { structure, terrain: {
      origin: [-8, 60, 21], world: "launcher/home", dimension: "the_end"
    } };
  `);
  const output = JSON.parse(run("run-build.mjs", file, "--json"));
  const terrain = { origin: [-8, 60, 21], world: "preview", dimension: "overworld" };
  assert.deepEqual(output.terrain, terrain);
  assert.deepEqual(JSON.parse(readFileSync(output.summaryPath, "utf8")), output);
  const root = NbtFile.read(readFileSync(output.nbtPath)).root;
  assert.deepEqual(JSON.parse(root.getString("pi_site")), terrain);
  assert.equal(root.get("pi_block_entities").getId(), 11);
  assert.deepEqual(root.getIntArray("pi_block_entities").toSimplifiedJson(), []);
  assert.match(run("run-build.mjs", file), /Preview terrain only.*-8, ?60, ?21/);

  const part = JSON.parse(run("run-build.mjs", recipe(t, "return structure;"), "--json"));
  const scene = JSON.parse(run("read.mjs", part.nbtPath, JSON.stringify({
    terrain: output.nbtPath, at: [-8, 61, 21], rotation: 90,
    inspection: { action: "heightmap" },
  })));
  assert.deepEqual(scene.origin, terrain.origin);
  assert.equal(scene.heightmap.heights[1][1], 61);
  assert.equal(scene.outside, 0);
});

test("snapshots index block entity positions in local coordinates", (t) => {
  const file = recipe(t, `
    api.setBlock(structure, [1, 1, 1], "chest", {}, api.createBlockNbt({ LootTable: "test:loot" }));
    return { structure, terrain: { origin: [-8, 60, 21] } };
  `);
  const output = JSON.parse(run("run-build.mjs", file, "--json"));
  const root = NbtFile.read(readFileSync(output.nbtPath)).root;
  assert.deepEqual(root.getIntArray("pi_block_entities").toSimplifiedJson(), [1, 1, 1]);
});

test("preview terrain requires three integer origin coordinates", (t) => {
  for (const origin of [undefined, [2, 3], [1, 2.5, 3], [1, "2", 3]]) {
    const file = recipe(t, `return { structure, terrain: ${JSON.stringify({ origin })} };`);
    assert.throws(() => run("run-build.mjs", file), /terrain\.origin/);
  }
});
