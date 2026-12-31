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

test("exported waystation has a reachable chest linked to the supply table", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "waystation-loot-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const runner = resolve(
    import.meta.dirname,
    "../tools/structure/run-build.mjs",
  );
  const { nbtPath } = JSON.parse(
    execFileSync(
      process.execPath,
      [runner, join(example, "build.mjs"), "--out-dir", dir, "--json"],
      { encoding: "utf8" },
    ),
  );
  const house = Structure.fromNbt(NbtFile.read(readFileSync(nbtPath)).root);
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
