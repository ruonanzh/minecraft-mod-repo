import assert from "node:assert/strict";
import test from "node:test";
import { decodePng, encodePng } from "../.pi/lib/png.ts";
import { samplePose } from "../.pi/lib/entity-motion.ts";
import { entityParts } from "../.pi/lib/entity-geometry.ts";
import { createModel } from "../tools/entity-model/create.ts";
import { parseModel } from "../tools/entity-model/bbmodel.ts";

const palette = { r: "#fd0102", b: "#0420ff", g: "#17e322", y: "#ffff0080" };
const box = { name: "snout", from: [-1, 1, 0], to: [2, 3, 4] };
function make(cubes, texture) {
  return parseModel(
    createModel({
      name: "demo",
      width: 32,
      height: 16,
      texture,
      palette,
      bones: [{ name: "head", pivot: [1, 2, 3], cubes }],
    }),
  );
}
function pixel(image, x, y) {
  const i = 4 * (Math.floor(y) * image.width + Math.floor(x));
  return image.rgba.toString("hex", i, i + 4);
}

test("fill and face rows work with automatic UVs, explicit UVs and a base PNG", () => {
  const texture = encodePng({
    width: 32,
    height: 16,
    rgba: Buffer.alloc(32 * 16 * 4, 0x15),
  });
  const painted = make(
    [
      { ...box, fill: "b", faces: { front: ["r.y", ".g."], left: "#119911" } },
      { ...box, uv: [0, 0], faces: { front: ["..r", "y.."] } },
    ],
    texture,
  );
  const image = decodePng(painted.texture);
  const [x, y] = painted.bones[0].cubes[0].uv;
  assert.ok(x >= 14 || y >= 6);
  assert.equal(pixel(image, x + 4, y + 4), "fd0102ff");
  assert.equal(pixel(image, x + 5, y + 4), "0420ffff");
  assert.equal(pixel(image, x + 6, y + 4), "ffff0080");
  assert.equal(pixel(image, x, y + 4), "119911ff");
  assert.equal(pixel(image, 4, 4), "15151515");
  assert.equal(pixel(image, 6, 4), "fd0102ff");
  assert.equal(pixel(image, 0, 0), "15151515");
  assert.equal(pixel(decodePng(texture), 6, 4), "15151515");
});

for (const mirror of [false, true]) {
  test(
    "each face reads upright through the rendered UVs, mirror=" + mirror,
    () => {
      const faces = {
        front: ["rgb", "grr"],
        back: ["yyb", "gry"],
        left: ["yybb", "bbrg"],
        right: ["rgby", "rbby"],
        top: ["rrr", "ggg", "bbb", "yby"],
        bottom: ["ggb", "yrr", "rbr", "ggg"],
      };
      const model = make([{ ...box, faces, mirror, uv: [3, 2] }]);
      const image = decodePng(model.texture);
      assert.equal(pixel(image, 0, 0), "00000000");
      const [part] = entityParts(samplePose(model), image.width, image.height);
      assert.equal(part.faces.length, 6);
      for (const { face, uv } of part.faces) {
        const rows = faces[face];
        const dx = Math.sign(uv[2] - uv[0]),
          dy = Math.sign(uv[7] - uv[1]);
        rows.forEach((row, j) =>
          [...row].forEach((key, i) => {
            const color = palette[key].slice(1).padEnd(8, "f");
            assert.equal(
              pixel(image, uv[0] + dx * (i + 0.5), uv[1] + dy * (j + 0.5)),
              color,
              face + " " + i + "," + j,
            );
          }),
        );
      }
    },
  );
}

test("a decimal translation preserves whole face sizes and UV packing", () => {
  const leg = (z) => ({
    from: [0, 0, z - 1],
    to: [1, 2, z + 1],
    faces: { left: ["rb", "gr"] },
  });
  const reference = make([leg(4), leg(-4)]);
  const shifted = make([leg(3.9), leg(-3.6)]);
  assert.deepEqual(shifted.texture, reference.texture);
  assert.deepEqual(shifted.bones[0].cubes[1].uv, [6, 0]);
  assert.throws(
    () => make([{ ...leg(3.9), to: [1, 2, 4.91] }]),
    /MODEL_PAINT.*whole/,
  );
});

test("a painted face identifies the part and bad row, key or face", () => {
  for (const [faces, reason] of [
    [{ front: ["rr", "rgb"] }, /MODEL_PAINT.*snout.*front.*row 1.*3.*2/i],
    [{ front: ["rrr"] }, /MODEL_PAINT.*snout.*front.*2 rows/i],
    [{ left: "q" }, /MODEL_PAINT.*snout.*left.*q/],
    [{ north: "#123456" }, /MODEL_PAINT.*snout.*north/],
  ])
    assert.throws(() => make([{ ...box, faces }]), reason);
});

test("legacy PNGs can keep noninteger geometry, and separate painted cubes can share a region", () => {
  const texture = encodePng({
    width: 16,
    height: 8,
    rgba: Buffer.alloc(16 * 8 * 4, 100),
  });
  assert.deepEqual(
    make([{ ...box, to: [1.5, 3, 4] }], texture).texture,
    texture,
  );
  const shared = make([
    { ...box, uv: [0, 0], fill: "b" },
    { ...box, uv: [0, 0], faces: { front: ["r..", "..."] } },
  ]);
  assert.equal(pixel(decodePng(shared.texture), 4, 4), "fd0102ff");
  assert.equal(pixel(decodePng(shared.texture), 5, 4), "0420ffff");
  assert.throws(
    () => make([{ ...box, fill: "b" }], texture),
    /MODEL_PAINT.*32.*16/,
  );
  assert.throws(
    () => make([{ ...box, fill: "b", uv: [20, 0] }]),
    /MODEL_PAINT.*snout/,
  );
});
