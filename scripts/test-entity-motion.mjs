import assert from "node:assert/strict";
import test from "node:test";
import { decodePng, encodePng } from "../.pi/lib/png.ts";
import { renderMotion, samplePose } from "../.pi/lib/entity-motion.ts";

const texture = encodePng({
  width: 32,
  height: 32,
  rgba: Buffer.from(
    Array(32 * 32)
      .fill([245, 50, 9, 255])
      .flat(),
  ),
});
function track(channel, targets, interpolation = "linear") {
  return {
    bone: "tail",
    target: "minecraft:" + channel,
    keyframes: targets.map((target, timestamp) => ({
      timestamp,
      target,
      interpolation: "minecraft:" + interpolation,
    })),
  };
}
const cube = {
  from: [-1, -1, 0],
  size: [2, 2, 4],
  uv: [0, 12],
  inflate: 0,
  mirror: false,
};
const clip = {
  name: "wag",
  loop: true,
  length: 2,
  animations: [
    track("position", [
      [0, 0, 0],
      [2, 4, -6],
      [0, 0, 0],
    ]),
    track("rotation", [
      [0, 0, 0],
      [0, 90, 0],
      [0, 0, 0],
    ]),
    track("scale", [
      [1, 1, 1],
      [1.5, 1, 0.5],
      [1, 1, 1],
    ]),
  ],
};
const model = {
  width: 32,
  height: 32,
  texture,
  clips: [clip],
  bones: [
    { name: "body", pivot: [0, 18, 0], rotation: [0, 0, 0], cubes: [] },
    {
      name: "tail",
      parent: "body",
      pivot: [1, 3, 4],
      rotation: [0, 0, 0],
      cubes: [cube],
    },
  ],
};

function close(actual, expected, epsilon = 1e-5) {
  assert.equal(actual.length, expected.length);
  actual.forEach((v, i) =>
    assert.ok(
      Math.abs(v - expected[i]) < epsilon,
      "expected " + expected + ", received " + actual,
    ),
  );
}

test("native box UVs, relative pivots, offsets and loop agree with the model layer", () => {
  const [[path, index, vertices]] = samplePose(model);
  assert.equal(path, "/body/tail");
  assert.equal(index, 0);
  assert.equal(vertices.length, 24);
  close(vertices[0], [2, 20, 8, 6 / 32, 12 / 32, 0, -1, 0]);
  close(vertices[12], [2, 20, 4, 6 / 32, 16 / 32, 0, 0, -1]);
  const mid = samplePose(model, clip, 0.5)[0][2];
  close(mid[0], [
    2 + 4.25 / Math.SQRT2,
    18,
    1 + 1.75 / Math.SQRT2,
    6 / 32,
    12 / 32,
    0,
    -1,
    0,
  ]);
  assert.deepEqual(samplePose(model, clip, 2.5)[0][2], mid);
  assert.deepEqual(samplePose(model, clip, 2)[0][2], vertices);
});

test("mirrored, inflated box under two rotated pivots follows the native pose", () => {
  const scene = {
    ...model,
    height: 64,
    bones: [
      { ...model.bones[0], pivot: [2, 18, -1], rotation: [-20, 15, 37] },
      {
        ...model.bones[1],
        rotation: [14, -19, 47],
        cubes: [
          {
            from: [-1, -2, 1],
            size: [3, 4, 6],
            mirror: true,
            inflate: 0.25,
            uv: [2, 3],
          },
        ],
      },
    ],
  };
  // Oracle: ModelPart.visit after KeyframeAnimations.animate at 500 ms.
  const linear = samplePose(scene, clip, 0.5)[0][2];
  close(
    linear[0],
    [
      5.1165123, 19.178207, 0.35305893, 0.34375, 0.140625, 0.9645074,
      -0.23618925, -0.11806859,
    ],
  );
  const smooth = structuredClone(clip);
  for (const t of smooth.animations)
    t.keyframes[1].interpolation = "minecraft:catmullrom";
  const curve = samplePose(scene, smooth, 0.5)[0][2];
  close(
    curve[12],
    [
      1.0368738, 20.128576, 0.61899257, 0.34375, 0.203125, -0.26281536,
      -0.79556185, -0.5459024,
    ],
  );
  close(
    curve[23],
    [
      6.8581705, 25.193626, -1.0069691, 0.625, 0.140625, 0.26281536, 0.79556185,
      0.5459024,
    ],
  );
});

test("the same camera preserves screen movement across a clip, even with focus", () => {
  const shift = {
    ...clip,
    loop: false,
    length: 1,
    animations: [
      track("position", [
        [0, 0, 0],
        [8, 0, 0],
      ]),
    ],
  };
  const scene = { ...model, clips: [shift] };
  const result = renderMotion(scene, {
    view: "front",
    focus: "TAIL",
    frames: 3,
  });
  assert.equal(result.animation, "wag");
  assert.deepEqual(result.times, [0, 0.5, 1]);
  const { width, height, rgba } = decodePng(result.png);
  assert.equal(width, height * 3);
  assert.ok(height >= 256);
  const y = Math.floor(height / 2);
  const centers = [];
  for (let i = 0; i < 3; i++) {
    const row = [];
    for (let x = 0; x < height; x++) {
      const offset = (width * y + height * i + x) * 4;
      if (rgba[offset + 1] < 90) row.push(x);
    }
    assert.ok(row.length > height * 0.1);
    centers.push((row[0] + row.at(-1)) / 2);
  }
  assert.ok(
    centers[1] > centers[0] + height / 4 &&
      centers[2] > centers[1] + height / 4,
  );
});

test("motion preview shows rest, single pose and evenly spaced frames for loops", () => {
  const rest = renderMotion(model, {});
  assert.equal(rest.view, "four");
  assert.equal(decodePng(rest.png).width, 1024);
  const bent = renderMotion(model, {
    animation: "wag",
    time: 0.5,
    view: "bottom",
  });
  assert.equal(decodePng(bent.png).width, 768);
  assert.notDeepEqual(bent.png, renderMotion(model, { view: "bottom" }).png);
  const strip = renderMotion(model, { frames: 8 });
  assert.equal(strip.view, "perspective");
  assert.deepEqual(strip.times, [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75]);
  const four = decodePng(renderMotion(model, { frames: 2, view: "four" }).png);
  assert.deepEqual([four.width, four.height], [1024, 512]);
});

test("preview reports missing choices, invalid samples and unknown focus", () => {
  assert.throws(
    () => renderMotion(model, { animation: "flap" }),
    /MODEL_ANIMATION:.*flap.*wag/,
  );
  const two = { ...model, clips: [clip, { ...clip, name: "jump" }] };
  assert.throws(
    () => renderMotion(two, { frames: 2 }),
    /MODEL_ANIMATION:.*jump/,
  );
  assert.throws(() => renderMotion(model, { time: 1, frames: 2 }), /MODEL_/);
  assert.throws(() => renderMotion(model, { frames: 9 }), /MODEL_FRAMES/);
  assert.throws(() => renderMotion(model, { time: -1 }), /MODEL_TIME/);
  assert.throws(
    () => renderMotion(model, { focus: "wings" }),
    /MODEL_FOCUS:.*tail/,
  );
});
