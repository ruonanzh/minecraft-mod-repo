import assert from "node:assert/strict";
import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  NbtChunk,
  NbtFile,
  NbtLongArray,
  NbtRegion,
  NbtTag,
  Structure,
} from "../vendor/structure/lodestone.mjs";
import { readArea, readLevel } from "../tools/structure/anvil.mjs";

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "anvil test "));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function nbt(text, compression = "zlib") {
  const file = NbtFile.create({ compression });
  file.root = NbtTag.fromString(text);
  return file;
}

function chunk(x, z, body) {
  const file = nbt(
    `{DataVersion:3955,xPos:${x},zPos:${z},Status:"minecraft:full",${body}}`,
  );
  return NbtChunk.create(x & 31, z & 31, file);
}

async function region(dir, x, z, ...chunks) {
  const path = join(dir, `r.${x}.${z}.mca`);
  const bytes = new NbtRegion(chunks).write();
  await writeFile(path, bytes);
  return path;
}

test("read the world name, version and integer spawn and player positions only", async (t) => {
  const dir = await fixture(t);
  const path = join(dir, "level.dat");
  await writeFile(
    path,
    nbt(
      `{Data:{
    LevelName:"Creek",DataVersion:3955,Version:{Name:"1.21.1"},
    SpawnX:4,SpawnY:72,SpawnZ:16,
    Player:{Dimension:"minecraft:overworld",Pos:[-1.2d,64.9d,10.1d],Inventory:[{id:"minecraft:gold_ingot"}]}
  }}`,
      "gzip",
    ).write(),
  );
  assert.deepEqual(await readLevel(path), {
    name: "Creek",
    version: "1.21.1",
    dataVersion: 3955,
    spawn: [4, 72, 16],
    player: [-2, 64, 10],
    playerDimension: "minecraft:overworld",
  });
  assert.deepEqual(await readdir(dir), ["level.dat"]);
});

test("read an inclusive cross-region crop with negative coordinates and local entity markers", async (t) => {
  const dir = await fixture(t);
  const west = chunk(
    -1,
    -1,
    `sections:[{Y:-1b,block_states:{palette:[
    {Name:"minecraft:air"},{Name:"minecraft:chest",Properties:{facing:"east"}}
  ]}}],block_entities:[
    {x:-1,y:-1,z:-1,id:"minecraft:chest",Items:[{id:"minecraft:apple"}]},
    {x:-5,y:-1,z:-1,id:"minecraft:chest"}
  ]`,
  );
  const words = Array(256).fill(0n);
  words[255] = 1n << 60n;
  west
    .getRoot()
    .getList("sections")
    .getCompound(0)
    .getCompound("block_states")
    .set("data", new NbtLongArray(words));
  west.markDirty();
  const file = await region(dir, -1, -1, west);
  const before = await readFile(file);
  await region(
    dir,
    0,
    -1,
    chunk(
      0,
      -1,
      'sections:[{Y:-1b,block_states:{palette:[{Name:"minecraft:stone"}]}}]',
    ),
  );
  const result = await readArea(dir, [-2, -1, -1], [0, -1, -1]);
  assert.equal(result.chunks, 2);
  assert.deepEqual(result.missing, []);
  assert.equal(result.blocks, 2);
  assert.deepEqual(result.materials, {
    "minecraft:chest": 1,
    "minecraft:stone": 1,
  });
  assert.equal(result.blockEntities, 1);
  assert.deepEqual(result.entities, [[1, 0, 0]]);
  const fileNbt = NbtFile.read(result.bytes);
  assert.equal(fileNbt.root.getNumber("DataVersion"), 3955);
  const s = Structure.fromNbt(fileNbt.root);
  assert.deepEqual(s.getSize(), [3, 1, 1]);
  assert.equal(s.getBlock([0, 0, 0]), null);
  assert.deepEqual(result.scene.getSize(), s.getSize());
  assert.equal(
    s.getBlock([1, 0, 0]).state.toString(),
    "minecraft:chest[facing=east]",
  );
  assert.equal(s.getBlock([1, 0, 0]).nbt, undefined);
  assert.equal(s.getBlock([2, 0, 0]).state.toString(), "minecraft:stone");
  assert.deepEqual(await readFile(file), before);
});

test("distinguish absent, unfinished and malformed chunks from a full air section", async (t) => {
  const dir = await fixture(t);
  const partial = chunk(1, 0, "sections:[]");
  partial.getRoot().set("Status", NbtTag.fromString('"minecraft:biomes"'));
  partial.markDirty();
  await region(
    dir,
    0,
    0,
    chunk(
      0,
      0,
      'sections:[{Y:12b,block_states:{palette:[{Name:"minecraft:cave_air"}]}}]',
    ),
    partial,
    chunk(
      2,
      0,
      'sections:[{Y:12b,block_states:{palette:[{Name:"minecraft:air"},{Name:"minecraft:sand"}]}}]',
    ),
  );
  const result = await readArea(dir, [15, 201, 0], [48, 201, 0]);
  assert.equal(result.chunks, 1);
  assert.equal(result.blocks, 0);
  assert.deepEqual(
    result.missing.map(({ x, z }) => [x, z]),
    [
      [1, 0],
      [2, 0],
      [3, 0],
    ],
  );
  assert.equal(new Set(result.missing.map((m) => m.reason)).size, 3);
});

test("missing region files are never created and region links are not followed", async (t) => {
  const dir = await fixture(t);
  const missing = await readArea(dir, [0, 0, 0], [0, 0, 0]);
  assert.equal(missing.missing.length, 1);
  assert.deepEqual(await readdir(dir), []);
  const real = await region(
    dir,
    7,
    7,
    chunk(
      0,
      0,
      'sections:[{Y:0b,block_states:{palette:[{Name:"minecraft:stone"}]}}]',
    ),
  );
  try {
    await symlink(real, join(dir, "r.0.0.mca"), "file");
  } catch (error) {
    if (error.code !== "EPERM") throw error;
    t.diagnostic("File links are not permitted on this host.");
    return;
  }
  const result = await readArea(dir, [0, 0, 0], [0, 0, 0]);
  assert.equal(result.chunks, 0);
  assert.equal(result.missing.length, 1);
  assert.equal(result.blocks, 0);
});

test("five-bit palette indices skip padding, and broken neighbors stay unknown", async (t) => {
  const dir = await fixture(t);
  const palette = Array.from(
    { length: 17 },
    (_, i) => `{Name:"${i ? "sample:variant_" + i : "minecraft:air"}"}`,
  );
  const valid = chunk(
    0,
    0,
    `sections:[{Y:0b,block_states:{palette:[${palette.join(",")}]}}]`,
  );
  const words = Array(Math.ceil(4096 / 12)).fill(0n);
  words[0] = 16n << 55n;
  words[1] = 9n;
  valid
    .getRoot()
    .getList("sections")
    .getCompound(0)
    .getCompound("block_states")
    .set("data", new NbtLongArray(words));
  valid.markDirty();
  const path = await region(
    dir,
    0,
    0,
    valid,
    chunk(1, 0, "sections:[{Y:0b}]"),
    chunk(
      2,
      0,
      'sections:[{Y:0b,block_states:{palette:[{Name:"minecraft:stone"}]}}]',
    ),
  );
  const bytes = await readFile(path);
  bytes[bytes.readUIntBE(8, 3) * 4096 + 4] = 4;
  await writeFile(path, bytes);
  const result = await readArea(dir, [11, 0, 0], [32, 0, 0]);
  assert.equal(
    result.scene.getBlock([0, 0, 0]).state.toString(),
    "sample:variant_16",
  );
  assert.equal(
    result.scene.getBlock([1, 0, 0]).state.toString(),
    "sample:variant_9",
  );
  assert.equal(result.blocks, 2);
  assert.deepEqual(
    result.missing.map((m) => m.x),
    [1, 2],
  );
});
