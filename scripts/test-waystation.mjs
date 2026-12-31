import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { NbtFile, Structure } from "../vendor/structure/lodestone.mjs";
import { reachability } from "../tools/structure/reachability.mjs";

const example = resolve(
  import.meta.dirname,
  "../reference/structure/waystation",
);
const json = (path) => JSON.parse(readFileSync(join(example, path), "utf8"));

function exportWaystation(t, recipe) {
  const dir = mkdtempSync(join(tmpdir(), "waystation-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const runner = resolve(
    import.meta.dirname,
    "../tools/structure/run-build.mjs",
  );
  const { nbtPath } = JSON.parse(
    execFileSync(
      process.execPath,
      [runner, join(example, recipe), "--out-dir", dir, "--json"],
      { encoding: "utf8" },
    ),
  );
  assert.equal(nbtPath, join(dir, "waystation.nbt"));
  return Structure.fromNbt(NbtFile.read(readFileSync(nbtPath)).root);
}

test("exported waystation has a reachable chest linked to the supply table", (t) => {
  const house = exportWaystation(t, "build.mjs");
  const chest = house.getBlock([4, 1, 6]);
  assert.equal(chest.state.getName().toString(), "minecraft:chest");
  assert.equal(chest.nbt.getString("id"), "minecraft:chest");
  assert.equal(chest.nbt.has("Items"), false);
  const [namespace, name] = chest.nbt.getString("LootTable").split(":");
  const table = json(`data/${namespace}/loot_table/${name}.json`);
  assert.equal(table.type, "minecraft:chest");
  assert.equal(house.getBlock([4, 2, 6]).state.getName().path, "air");
  const route = reachability(house, { start: [4, 1, 0], targets: [[4, 1, 5]] });
  assert.equal(route.targets[0].reachable, true);
});

test("terrain variant supports the floor and clears only the paved approach", (t) => {
  const house = exportWaystation(t, "terrain.mjs");
  const block = (x, y, z) => house.getBlock([x, y, z])?.state.getName().path;
  assert.deepEqual(house.getSize(), [9, 13, 12]);
  assert.equal(block(4, 3, 7), "lodestone");
  for (let y = 0; y < 3; y++) {
    assert.equal(block(1, y, 10), "cobblestone");
    assert.equal(block(4, y, 0), "cobblestone");
  }
  for (let z = 0; z < 3; z++) {
    for (const x of [3, 4, 5]) {
      assert.equal(block(x, 3, z), "stone_bricks");
      for (let y = 4; y <= 6; y++) assert.equal(block(x, y, z), "air");
    }
    assert.equal(house.getBlock([2, 4, z]), null);
    assert.equal(house.getBlock([6, 4, z]), null);
  }
  const route = reachability(house, { start: [4, 4, 0], targets: [[4, 4, 8]] });
  assert.equal(route.targets[0].reachable, true);
  const chest = house.getBlock([4, 4, 9]);
  assert.equal(chest.nbt.getString("LootTable"), "waystation:chests/supplies");
});

test("waystation rewards always include bread and one of two additional items", () => {
  const table = json("data/waystation/loot_table/chests/supplies.json");
  const [bread, extra] = table.pools;
  assert.equal(bread.rolls, 1);
  assert.equal(bread.entries.length, 1);
  const entry = bread.entries[0];
  assert.equal(entry.name, "minecraft:bread");
  assert.equal(entry.functions[0].function, "minecraft:set_count");
  assert.equal(entry.functions[0].count, 2);
  assert.equal(extra.rolls, 1);
  assert.deepEqual(extra.entries.map((item) => item.name).sort(), [
    "minecraft:apple",
    "minecraft:torch",
  ]);
});
