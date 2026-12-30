import assert from "node:assert/strict";
import test from "node:test";
import { Structure } from "../vendor/structure/lodestone.mjs";
import { createOverlay } from "../tools/structure/overlay.mjs";

test("an overlay changes explicit blocks only and counts affected terrain", () => {
  const land = new Structure([9, 1, 1]);
  for (const [x, name] of [
    "grass_block",
    "chest",
    "dirt",
    "oak_log",
    "stone",
    "sand",
  ].entries())
    land.addBlock([x, 0, 0], name, name === "oak_log" ? { axis: "x" } : {});
  const part = new Structure([8, 1, 1]);
  part.addBlock([0, 0, 0], "air");
  part.addBlock([1, 0, 0], "structure_void");
  part.addBlock([2, 0, 0], "oak_log", { axis: "z" });
  part.addBlock([3, 0, 0], "stone");
  part.addBlock([5, 0, 0], "spruce_planks");
  part.addBlock([6, 0, 0], "void_air");
  const overlay = createOverlay(land, part, [-21, 54, 17], [[1, 0, 0]]);
  const { scene, stats } = overlay([-20, 54, 17]);
  assert.deepEqual(stats, {
    placed: 5,
    replaced: 2,
    filled: 1,
    cleared: 1,
    unchanged: 2,
    outside: 0,
    containers: 1,
    size: [8, 1, 1],
    materials: { "minecraft:chest": 1, "minecraft:oak_log": 1 },
  });
  const name = (x) => scene.getBlock([x, 0, 0]).state.getName().path;
  assert.equal(name(1), "air");
  assert.equal(name(2), "dirt");
  assert.equal(name(5), "sand");
  assert.equal(name(6), "spruce_planks");

  const moved = overlay([-22, 54, 17]);
  assert.equal(moved.stats.outside, 1);
  assert.equal(moved.stats.containers, 1);
  assert.equal(moved.scene.getBlock([1, 0, 0]).state.getName().path, "oak_log");
  assert.equal(name(1), "air");
  assert.equal(land.getBlock([1, 0, 0]).state.getName().path, "chest");
  assert.equal(land.getBlock([6, 0, 0]), null);
  assert.equal(overlay([-20, 55, 17]).stats.outside, 5);
});

test("each rotation starts at the minimum world corner and retains template padding", () => {
  const part = new Structure([4, 1, 2]);
  part.addBlock([0, 0, 1], "oak_stairs", {
    facing: "west",
    shape: "inner_right",
  });
  const land = new Structure([6, 3, 6]);
  land.addBlock([1, 1, 1], "oak_stairs", {
    shape: "inner_right",
    facing: "north",
  });
  const overlay = createOverlay(land, part, [16, -60, -16]);
  for (const [degrees, x, z, facing] of [
    [0, 1, 2, "west"],
    [90, 1, 1, "north"],
    [180, 4, 1, "east"],
    [270, 2, 4, "south"],
  ]) {
    const { scene, stats } = overlay([17, -59, -15], degrees);
    assert.deepEqual(stats.size, degrees % 180 ? [2, 1, 4] : [4, 1, 2]);
    assert.deepEqual(scene.getBlock([x, 1, z]).state.getProperties(), {
      facing,
      shape: "inner_right",
    });
    assert.equal(stats.unchanged, degrees === 90 ? 1 : 0);
  }
  assert.equal(part.getBlock([0, 0, 1]).state.getProperty("facing"), "west");
});

test("horizontal connections, directions, axes, rails and signs rotate together", () => {
  const cases = [
    [
      "stone_brick_wall",
      { west: "none", north: "tall", east: "low", south: "none", up: "true" },
      { north: "none", east: "tall", south: "low", west: "none", up: "true" },
    ],
    ["birch_log", { axis: "x" }, { axis: "z" }],
    ["chain", { axis: "y" }, { axis: "y" }],
    ["rail", { shape: "north_west" }, { shape: "north_east" }],
    ["powered_rail", { shape: "east_west" }, { shape: "north_south" }],
    ["rail", { shape: "ascending_south" }, { shape: "ascending_west" }],
    ["spruce_sign", { rotation: "14" }, { rotation: "2" }],
    ["crafter", { orientation: "up_west" }, { orientation: "up_north" }],
    ["dispenser", { facing: "down" }, { facing: "down" }],
  ];
  const part = new Structure([1, cases.length, 1]);
  cases.forEach(([name, props], y) => part.addBlock([0, y, 0], name, props));
  const overlay = createOverlay(new Structure(part.getSize()), part, [0, 0, 0]);
  const { scene } = overlay([0, 0, 0], 90);
  cases.forEach(([, , expected], y) =>
    assert.deepEqual(scene.getBlock([0, y, 0]).state.getProperties(), expected),
  );
});
