import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { NbtFile, Structure } from "../vendor/structure/lodestone.mjs";

// Run real recipes. Read the exported NBT to catch placement and material errors.
function build(t, recipe) {
  const cwd = mkdtempSync(join(tmpdir(), "terrain recipe "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const file = join(cwd, "test.mjs");
  writeFileSync(
    file,
    `import assert from "node:assert/strict"; export default ${recipe}`,
  );
  const runner = resolve(
    import.meta.dirname,
    "../tools/structure/run-build.mjs",
  );
  const summary = execFileSync(process.execPath, [runner, file, "--json"], {
    cwd,
    encoding: "utf8",
    stdio: "pipe",
  });
  const s = Structure.fromNbt(
    NbtFile.read(readFileSync(JSON.parse(summary).nbtPath)).root,
  );
  return (x, y, z) => s.getBlock([x, y, z])?.state.toString();
}

test("a sparse heightmap fills from a chosen layer and accepts a material function", (t) => {
  const block = build(t, (api) => {
    const s = api.createStructure([4, 8, 2]);
    const map = api.heightmap([4, 2], (x, z) => (x === 3 ? null : x + z + 1));
    assert.equal(map.get(2, 1), 4);
    assert.equal(map.get(4, 0), null);
    map.set(1, 0, 3).set(0, 0, null);
    map.fill(
      s,
      (x, y, z, top) => (y === top ? "grass_block" : z ? "stone" : "sand"),
      { fromY: 2 },
    );
    return s;
  });
  assert.equal(block(1, 1, 0), undefined);
  assert.equal(block(1, 2, 0), "minecraft:sand");
  assert.equal(block(1, 3, 0), "minecraft:grass_block");
  assert.equal(block(2, 3, 1), "minecraft:stone");
  assert.equal(block(2, 4, 1), "minecraft:grass_block");
  assert.equal(block(3, 2, 1), undefined);
});

test("heightmapFrom preserves scene coordinates, filters a volume and ignores selected IDs", (t) => {
  build(t, (api) => {
    const s = api.createStructure([9, 12, 7]);
    api.fill(s, [2, 1, 3], [6, 2, 6], "sand");
    api.setBlock(s, [4, 3, 4], "stone");
    api.setBlock(s, [4, 4, 4], "air");
    api.setBlock(s, [4, 5, 4], "cave_air");
    api.setBlock(s, [4, 6, 4], "void_air");
    api.setBlock(s, [5, 5, 4], "water");
    api.setBlock(s, [5, 6, 4], "oak_leaves");
    api.setBlock(s, [5, 8, 4], "spruce_planks");
    const map = api.heightmapFrom(s, {
      from: [3, 2, 4],
      to: [5, 6, 5],
      ignore: ["water", "minecraft:oak_leaves"],
    });
    assert.equal(map.get(2, 4), null);
    assert.equal(map.get(3, 3), null);
    assert.equal(map.get(4, 4), 3);
    assert.equal(map.get(5, 4), 2);
    assert.equal(map.get(5, 5), 2);
    assert.equal(api.heightmapFrom(s).get(5, 4), 8);
    return s;
  });
});

test("flatten blends beyond the pad and smooth uses simultaneous passes without filling holes", (t) => {
  build(t, (api) => {
    const map = api.heightmap([7, 1], (x) => (x === 6 ? null : 0));
    map.set(3, 0, 9).flatten({ from: [2, 0], to: [3, 0] });
    assert.equal(map.get(2, 0), 5);
    assert.equal(map.get(3, 0), 5);
    assert.equal(map.get(4, 0), 0);
    map.flatten({ from: [2, 0], to: [3, 0], height: 12, falloff: 2 });
    assert.ok(map.get(1, 0) > 0 && map.get(1, 0) < 12);
    assert.equal(map.get(3, 0), 12);
    assert.equal(map.get(6, 0), null);
    const line = api.heightmap([4, 1], (x) => [0, 12, 0, null][x]);
    line.smooth();
    assert.deepEqual(
      [0, 1, 2, 3].map((x) => line.get(x, 0)),
      [6, 4, 6, null],
    );
    line.smooth({ radius: 1, iterations: 2 });
    assert.deepEqual(
      [0, 1, 2, 3].map((x) => line.get(x, 0)),
      [5, 5, 5, null],
    );
    const s = api.createStructure([7, 13, 1]);
    return map.fill(s, "stone");
  });
});

test("placeOnTerrain uses solid columns and fills only the gap under a sparse part", (t) => {
  const block = build(t, (api) => {
    const s = api.createStructure([8, 12, 2]);
    const terrain = api.heightmap([8, 2], (x) => [0, 1, 2, 9, 4, 0, 0, 0][x]);
    terrain.fill(s, "dirt");
    const part = api.createStructure([4, 5, 1]);
    api.setBlock(part, [1, 2, 0], "oak_planks");
    api.setBlock(part, [2, 3, 0], "air");
    api.setBlock(part, [3, 2, 0], "oak_planks");
    const placed = api.placeOnTerrain(s, part, terrain, {
      at: [1, 1],
      foundation: "stone",
    });
    assert.deepEqual(placed.toWorld([1, 2, 0]), [2, 5, 1]);
    return s;
  });
  assert.equal(block(2, 2, 1), "minecraft:dirt");
  assert.equal(block(2, 3, 1), "minecraft:stone");
  assert.equal(block(2, 4, 1), "minecraft:stone");
  assert.equal(block(2, 5, 1), "minecraft:oak_planks");
  assert.equal(block(3, 4, 1), "minecraft:dirt");
  assert.equal(block(3, 6, 1), "minecraft:air");
  assert.equal(block(4, 4, 1), "minecraft:dirt");
});

test("a raised part can have selected piers or no foundation", (t) => {
  const block = build(t, (api) => {
    const s = api.createStructure([6, 9, 2]);
    const map = api.heightmap([6, 2], (x) => (x === 3 ? null : 1));
    map.fill(s, "dirt");
    const part = api.createStructure([4, 1, 1]);
    api.fill(part, [0, 0, 0], [3, 0, 0], "stone_bricks");
    api.placeOnTerrain(s, part, map, {
      at: [1, 0],
      height: 4,
      foundation: "oak_log[axis=y]",
      footprint: [
        [0, 0],
        [2, 0],
        [3, 0],
      ],
    });
    api.placeOnTerrain(s, part, map, { at: [1, 1], height: 4 });
    return s;
  });
  assert.equal(block(1, 2, 0), "minecraft:oak_log[axis=y]");
  assert.equal(block(2, 2, 0), undefined);
  assert.equal(block(3, 2, 0), undefined);
  assert.equal(block(4, 4, 0), "minecraft:oak_log[axis=y]");
  assert.equal(block(1, 4, 1), undefined);
  assert.equal(block(1, 5, 1), "minecraft:stone_bricks");
});

test("failed placements leave no piers and successful ones preserve explicit air under a floor", (t) => {
  const block = build(t, (api) => {
    const s = api.createStructure([3, 6, 1]);
    const part = api.createStructure([2, 2, 1]);
    api.fill(part, [0, 1, 0], [1, 1, 0], "smooth_stone");
    api.setBlock(part, [0, 0, 0], "air");
    const map = api.heightmap([3, 1]);
    const options = { at: [2, 0], height: 3, foundation: "bricks" };
    assert.throws(
      () => api.placeOnTerrain(s, part, map, { at: [0, 0] }),
      /height/,
    );
    map.set(0, 0, 1).set(1, 0, 0).set(2, 0, 1);
    assert.throws(() => api.placeOnTerrain(s, part, map, options), /outside/);
    assert.equal(s.getBlocks().length, 0);
    api.placeOnTerrain(s, part, map, { ...options, at: [0, 0] });
    return s;
  });
  assert.equal(block(0, 2, 0), "minecraft:bricks");
  assert.equal(block(0, 3, 0), "minecraft:air");
  assert.equal(block(1, 3, 0), "minecraft:bricks");
  assert.equal(block(0, 4, 0), "minecraft:smooth_stone");
});
