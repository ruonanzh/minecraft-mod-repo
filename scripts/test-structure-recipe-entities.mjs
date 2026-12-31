import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { NbtFile, Structure } from "../vendor/structure/lodestone.mjs";

const runner = resolve(import.meta.dirname, "../tools/structure/run-build.mjs");

function build(t, body, ...flags) {
  const cwd = mkdtempSync(join(tmpdir(), "recipe entities "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const recipe = join(cwd, "sample.mjs");
  writeFileSync(
    recipe,
    `
    import { readFileSync } from "node:fs";
    export default function (api) {
      const structure = api.createStructure([4, 4, 3]);
      ${body}
    }
  `,
  );
  const summary = JSON.parse(
    execFileSync(process.execPath, [runner, recipe, "--json", ...flags], {
      cwd,
      encoding: "utf8",
      stdio: "pipe",
    }),
  );
  return { ...summary, root: NbtFile.read(readFileSync(summary.nbtPath)).root };
}

test("recipe writes local entity positions and typed rotation separately from chest data", (t) => {
  const built = build(
    t,
    `
    api.setBlock(structure, [0, 0, 0], "chest", {}, api.createBlockNbt({ LootTable: "sample:supplies" }));
    const nbt = { PersistenceRequired: true, Health: new api.NbtFloat(12) };
    return { structure, entities: [
      { id: "minecraft:husk", pos: [1.75, 1, 2.5], rotation: [-45, 7.5], nbt },
      { id: "example:bird", pos: [0.5, 2, 0.5] },
    ] };
  `,
  );
  const entities = built.root.getList("entities");
  assert.equal(entities.length, 2);
  assert.equal(built.entityCount, 2);
  const first = entities.getCompound(0);
  assert.deepEqual(first.getList("pos").toSimplifiedJson(), [1.75, 1, 2.5]);
  assert.equal(first.getList("pos").getType(), 6); // double
  assert.deepEqual(first.getList("blockPos").toSimplifiedJson(), [1, 1, 2]);
  assert.equal(first.getList("blockPos").getType(), 3); // int
  const nbt = first.getCompound("nbt");
  assert.equal(nbt.getString("id"), "minecraft:husk");
  assert.equal(nbt.getBoolean("PersistenceRequired"), true);
  assert.equal(nbt.get("PersistenceRequired").getId(), 1); // byte
  assert.equal(nbt.get("Health").getId(), 5); // float
  assert.deepEqual(nbt.getList("Rotation").toSimplifiedJson(), [-45, 7.5]);
  assert.equal(nbt.getList("Rotation").getType(), 5);
  assert.equal(
    entities.getCompound(1).getCompound("nbt").getString("id"),
    "example:bird",
  );
  const chest = Structure.fromNbt(built.root).getBlock([0, 0, 0]);
  assert.equal(chest.nbt.getString("LootTable"), "sample:supplies");
});

test("recipe can retain typed records from an existing template and append a new entity", (t) => {
  const source = build(
    t,
    `
    const nbt = api.createBlockNbt({ CustomName: '{"text":"Clock"}', Age: new api.NbtShort(13) });
    return { structure, entities: [{ id: "minecraft:cat", pos: [1, 1, 1], nbt }] };
  `,
  );
  const next = build(
    t,
    `
    const root = api.lodestone.NbtFile.read(readFileSync(${JSON.stringify(source.nbtPath)})).root;
    const entities = api.readEntities(root);
    entities.push({ id: "minecraft:rabbit", pos: [2, 1, 1] });
    return { structure: api.Structure.fromNbt(root), entities };
  `,
    "--no-block-state-updates",
    "--compression",
    "none",
  );
  const entries = next.root.getList("entities");
  assert.equal(entries.length, 2);
  assert.deepEqual(
    entries.get(0).toJson(),
    source.root.getList("entities").get(0).toJson(),
  );
  assert.equal(entries.getCompound(0).getCompound("nbt").get("Age").getId(), 2);
  assert.equal(
    entries.getCompound(1).getCompound("nbt").getString("id"),
    "minecraft:rabbit",
  );
});

test("plain recipes keep the existing block-only output", (t) => {
  const { root, entityCount } = build(t, `return structure;`);
  assert.equal(entityCount, 0);
  assert.equal(root.getList("entities").length, 0);
});

test("invalid entity lists, positions and rotations identify the faulty input", (t) => {
  for (const [entities, message] of [
    ["{}", /entities: expected a list/],
    ['[{ id: "test:fish", pos: [0, Infinity, 0] }]', /entities\[0\].*position/],
    [
      '[{ id: "test:fish", pos: [0, 0, 0], rotation: [50] }]',
      /entities\[0\].*rotation/,
    ],
  ]) {
    assert.throws(
      () => build(t, `return { structure, entities: ${entities} };`),
      message,
    );
  }
});
