import test from "node:test";
import assert from "node:assert/strict";
import { Structure } from "../vendor/structure/lodestone.mjs";
import { reachability } from "../tools/structure/reachability.mjs";

function hall() {
  const s = new Structure([5, 6, 1]);
  for (let x = 0; x < 5; x++) s.addBlock([x, 0, 0], "stone");
  return s;
}
function cross(s, options = {}) {
  return reachability(s, { start: [0, 1, 0], targets: [[4, 1, 0]], ...options })
    .targets[0];
}

test("flat routes report support and head obstruction at the correct end", () => {
  const s = hall();
  assert.equal(cross(s).reachable, true);
  s.addBlock([4, 2, 0], "stone");
  assert.equal(cross(s).reason, "INSUFFICIENT_HEADROOM");
  assert.deepEqual(cross(s).nearestReachable, [3, 1, 0]);
  s.addBlock([0, 0, 0], "air");
  assert.equal(cross(s).reason, "START_NO_SUPPORT");
  assert.equal(cross(s).nearestReachable, undefined);
});

test("a one-block rise and descent need clearance above the lower cell", () => {
  const s = hall();
  s.addBlock([2, 1, 0], "stone");
  assert.equal(cross(s).reachable, true);
  s.addBlock([1, 3, 0], "stone");
  assert.equal(cross(s).reachable, false);
  assert.equal(
    cross(s, { start: [4, 1, 0], targets: [[0, 1, 0]] }).reachable,
    false,
  );
});

test("a ladder joins floors and a missing middle rung breaks the route", () => {
  const s = hall();
  for (let y = 1; y <= 3; y++)
    s.addBlock([1, y, 0], "ladder", { facing: "west" });
  for (let y = 1; y <= 3; y++) s.addBlock([2, y, 0], "stone");
  const opts = { targets: [[2, 4, 0]] };
  assert.equal(cross(s, opts).reachable, true);
  s.addBlock([1, 2, 0], "air");
  assert.equal(cross(s, opts).reachable, false);
});

test("each ladder rung needs support opposite its facing", () => {
  const s = hall();
  const opts = { targets: [[2, 4, 0]] };
  for (let y = 1; y <= 3; y++) {
    s.addBlock([2, y, 0], "stone");
    s.addBlock([1, y, 0], "ladder", { facing: "east" });
  }
  assert.equal(cross(s, opts).reachable, false);
  for (let y = 1; y <= 3; y++)
    s.addBlock([1, y, 0], "ladder", { facing: "west" });
  assert.equal(cross(s, opts).reachable, true);
  s.addBlock([2, 2, 0], "air");
  assert.equal(cross(s, opts).reachable, false);
});

test("ordinary signs allow passage without providing a foothold", () => {
  const s = hall();
  for (const name of ["oak_sign", "birch_wall_sign"]) {
    s.addBlock([1, 1, 0], name);
    assert.equal(cross(s, { targets: [[1, 1, 0]] }).reachable, true);
    assert.equal(cross(s, { targets: [[1, 2, 0]] }).reason, "NO_SUPPORT");
  }
});

test("door policy, barriers and fluids do not create false footholds", () => {
  for (const block of [
    "oak_fence",
    "cobblestone_wall",
    "iron_bars",
    "iron_door",
    "water",
    "lava",
  ]) {
    const s = hall();
    s.addBlock([2, 1, 0], block);
    assert.equal(cross(s, { openDoors: true }).reachable, false, block);
  }
  const s = hall();
  s.addBlock([2, 1, 0], "oak_door", { open: "true" });
  assert.equal(cross(s).reachable, true);
  s.addBlock([2, 1, 0], "other:pedestal");
  const r = reachability(s, { start: [0, 1, 0], targets: [[4, 1, 0]] });
  assert.ok(r.limitations.some((t) => t.includes("other:pedestal")));
});

test("half-height and stair direction matter at a change of floor", () => {
  const s = hall();
  s.addBlock([2, 1, 0], "stone_stairs", { facing: "east", half: "bottom" });
  const toStep = { targets: [[2, 2, 0]] };
  assert.equal(cross(s, toStep).reachable, true);
  s.addBlock([2, 1, 0], "stone_stairs", { facing: "west", half: "bottom" });
  assert.equal(cross(s, toStep).reachable, false);
  s.addBlock([2, 1, 0], "stone_slab", { type: "bottom" });
  assert.equal(cross(s, toStep).reachable, true);
  s.addBlock([1, 3, 0], "stone");
  s.addBlock([2, 1, 0], "stone_slab", { type: "double" });
  assert.equal(cross(s, toStep).reachable, false);
});

test("an isolated diagonal, a gap or a high ledge does not count as a route", () => {
  const s = new Structure([4, 5, 3]);
  for (const pos of [
    [0, 0, 0],
    [1, 0, 1],
    [2, 0, 0],
    [0, 2, 1],
  ])
    s.addBlock(pos, "stone");
  const r = reachability(s, {
    start: [0, 1, 0],
    targets: [
      [1, 1, 1],
      [2, 1, 0],
      [0, 3, 1],
    ],
  });
  assert.equal(r.reachableCount, 1);
  assert.ok(r.targets.every((t) => !t.reachable));
});
