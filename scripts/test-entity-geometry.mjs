import assert from "node:assert/strict";
import test from "node:test";
import { decodePng, encodePng } from "../.pi/lib/png.ts";
import { entityParts, renderEntityModel } from "../.pi/lib/entity-geometry.ts";

const png = encodePng({
  width: 2,
  height: 2,
  rgba: Buffer.from([
    255, 0, 0, 255, 0, 255, 0, 255,
    0, 0, 255, 255, 255, 255, 0, 255,
  ]),
});

// The four texture corners mark red, green, blue and yellow quadrants.
function panel(project, mirror = false) {
  return [[1, 0], [0, 0], [0, 1], [1, 1]].map(([u, v]) => {
    const [x, y, z, ...normal] = project(2 * u - 1, 2 * v - 1);
    return [x, y, z, mirror ? 1 - u : u, v, ...normal];
  });
}
const views = {
  front: (x, y) => [x, y, -1, 0, 0, -1],
  back: (x, y) => [-x, y, 1, 0, 0, 1],
  left: (x, y) => [-1, y, -x, -1, 0, 0],
  right: (x, y) => [1, y, x, 1, 0, 0],
  top: (x, y) => [x, -1, -y, 0, -1, 0],
  bottom: (x, y) => [x, 1, y, 0, 1, 0],
};
const mesh = [["/head", 0, Object.values(views).flatMap(fn => panel(fn))]];
function bands({ width, rgba }, x, y) {
  const offset = 4 * (y * width + x);
  return [...rgba.subarray(offset, offset + 3)].map(c => Number(c > 90)).join("");
}

test("default entity preview frames each view and samples the visible face in all six directions", () => {
  const four = decodePng(renderEntityModel(mesh, png));
  assert.equal(four.width, 1024);
  assert.equal(four.height, 1024);
  assert.equal(bands(four, 640, 128), "100");
  for (const side in views) {
    const image = decodePng(renderEntityModel(mesh, png, side));
    assert.equal(image.width, 768);
    assert.equal(image.height, 768);
    assert.deepEqual(
      [[200, 200], [600, 200], [200, 600], [600, 600]].map(([x, y]) => bands(image, x, y)),
      ["100", "010", "001", "110"],
      side,
    );
  }
});

test("UV coordinates follow the displayed corners, including mirrored sides, quarter turns and shared areas", () => {
  const flipped = panel(views.front, true);
  const rotated = panel((x, y) => views.front(-y, x));
  const unique = panel(views.back);
  for (const point of unique) point[3] /= 2;
  const cubes = [["/left", 2, flipped], ["/right", 5, rotated], ["/back", 0, unique]];
  const [left, right, back] = entityParts(cubes, 64, 32);
  assert.deepEqual(left, {
    path: "/left", cube: 2,
    faces: [{ face: "front", uv: [64, 0, 0, 0, 0, 32, 64, 32], region: 1 }],
    sharedWith: ["/right#5"],
  });
  assert.deepEqual(right.sharedWith, ["/left#2"]);
  assert.deepEqual(right.faces, [{ face: "front", uv: [0, 32, 0, 0, 64, 0, 64, 32], region: 1 }]);
  assert.deepEqual(back.sharedWith, []);
  assert.deepEqual(back.faces, [{ face: "back", uv: [0, 0, 32, 0, 32, 32, 0, 32], region: 2 }]);
  assert.deepEqual(entityParts(mesh, 2, 2)[0].faces,
    Object.keys(views).map(face => ({ face, uv: [0, 0, 2, 0, 2, 2, 0, 2], region: 1 })));
  assert.equal(bands(decodePng(renderEntityModel([cubes[0]], png, "front")), 200, 200), "010");
});

test("entity focus uses a case-insensitive part fragment or cube index and diagnoses absent names", () => {
  const cubes = [
    ["/head/nose", 0, panel(views.front)],
    ["/head/nose", 1, panel((x, y) => views.front(x + 9, y))],
  ];
  const both = decodePng(renderEntityModel(cubes, png, "front", "HEAD"));
  const one = decodePng(renderEntityModel(cubes, png, "front", "Nose#1"));
  assert.equal(bands(both, 200, 200), "111");
  assert.equal(bands(one, 200, 200), "100");
  assert.throws(() => renderEntityModel(cubes, png, "front", "  "), /MODEL_FOCUS: Supply/);
  assert.throws(() => renderEntityModel(cubes, png, "front", "wing"), /MODEL_FOCUS: No matching parts.*nose/);
});
