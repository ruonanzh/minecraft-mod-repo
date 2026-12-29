import assert from "node:assert/strict";
import test from "node:test";
import {
  NbtByte,
  NbtCompound,
  NbtList,
  NbtLong,
  Structure,
} from "../vendor/structure/lodestone.mjs";
import { bounds, place } from "../tools/structure/composition.mjs";

test("bounds ignores empty space and vanilla air and includes both occupied corners", () => {
  const part = new Structure([7, 5, 8]);
  assert.equal(bounds(part), null);
  part.addBlock([0, 0, 0], "air");
  part.addBlock([6, 4, 7], "minecraft:cave_air");
  part.addBlock([4, 1, 7], "void_air");
  assert.equal(bounds(part), null);
  part.addBlock([2, 3, 1], "oak_planks");
  part.addBlock([5, 2, 6], "stone");
  assert.deepEqual(bounds(part), { min: [2, 2, 1], max: [5, 3, 6] });
  part.addBlock([5, 2, 6], "air");
  assert.deepEqual(bounds(part), { min: [2, 3, 1], max: [2, 3, 1] });
});

test("place uses local origins, including padding, and supports nesting and repeated copies", () => {
  const window = new Structure([3, 2, 1]);
  window.addBlock([1, 1, 0], "glass");
  const wall = new Structure([6, 4, 1]);
  const inset = place(wall, window, [2, 2, 0]);
  const scene = new Structure([8, 6, 8]);
  const origin = [2, 1, 3];
  const first = place(scene, wall, origin);
  origin[2] = 7;
  const second = place(scene, wall, origin);
  const local = inset.toWorld([1, 1, 0]);
  assert.deepEqual(first.toWorld(local), [5, 4, 3]);
  assert.deepEqual(second.toWorld(local), [5, 4, 7]);
  assert.equal(scene.getBlock([5, 4, 3]).state.getName().path, "glass");
  assert.equal(scene.getBlock([5, 4, 7]).state.getName().path, "glass");
  assert.equal(scene.getBlocks().length, 2);
});

test("place copies explicit air but leaves unstored positions untouched", () => {
  const part = new Structure([3, 1, 1]);
  part.addBlock([0, 0, 0], "air");
  part.addBlock([2, 0, 0], "bricks");
  const scene = new Structure([4, 1, 1]);
  scene.addBlock([1, 0, 0], "stone").addBlock([2, 0, 0], "gold_block");
  place(scene, part, [1, 0, 0]);
  assert.equal(scene.getBlock([1, 0, 0]).state.getName().path, "air");
  assert.equal(scene.getBlock([2, 0, 0]).state.getName().path, "gold_block");
  assert.equal(scene.getBlock([3, 0, 0]).state.getName().path, "bricks");
});

test("each copy retains block properties and independent typed block entity data", () => {
  const item = new NbtCompound().set("Slot", new NbtByte(5));
  const nbt = new NbtCompound()
    .set("Items", new NbtList([item]))
    .set("LootTableSeed", new NbtLong(7777777777777777777n));
  const part = new Structure([1, 1, 1]);
  part.addBlock([0, 0, 0], "chest", { facing: "west" }, nbt);
  const scene = new Structure([2, 1, 1]);
  place(scene, part, [0, 0, 0]);
  place(scene, part, [1, 0, 0]);
  const first = scene.getBlock([0, 0, 0]);
  assert.equal(first.state.getProperty("facing"), "west");
  assert.deepEqual(first.nbt.toJson(), nbt.toJson());
  first.nbt.getList("Items").get(0).set("Slot", new NbtByte(0));
  assert.equal(item.getNumber("Slot"), 5);
  const second = Structure.fromNbt(scene.toNbt()).getBlock([1, 0, 0]);
  assert.deepEqual(second.nbt.toJson(), nbt.toJson());
});

test("place rejects invalid positions and out-of-bounds blocks before writing a partial copy", () => {
  const part = new Structure([2, 1, 1]);
  part.addBlock([0, 0, 0], "stone").addBlock([1, 0, 0], "air");
  const scene = new Structure([2, 1, 1]);
  assert.throws(() => place(scene, part, [1, 0, 0]), /outside/i);
  assert.throws(() => place(scene, part, [0.5, 0, 0]), /place/);
  assert.equal(scene.getBlocks().length, 0);
  const copy = place(scene, part, [0, 0, 0]);
  assert.throws(() => copy.toWorld([2, 1]), /toWorld/);
});
