import assert from "node:assert/strict";
import test from "node:test";
import { decodePng, encodePng } from "../.pi/lib/png.ts";
import { renderMotion, samplePose } from "../.pi/lib/entity-motion.ts";
import { poseBounds } from "../tools/entity-model/pose.ts";
import * as poses from "../tools/entity-model/pose.ts";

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

test("attachments inherit empty parents, local XYZ and the ground origin without changing the source", () => {
  const bones = [
    {
      name: "root",
      path: "/",
      parent: null,
      pivot: [2, 3, 1],
      rotation: [0, 0, 90],
      cubes: 0,
    },
    {
      name: "mount",
      path: "/mount",
      parent: "/",
      pivot: [2, 0, 0],
      rotation: [90, 0, 0],
      cubes: 0,
    },
    {
      name: "tip",
      path: "/mount/tip",
      parent: "/mount",
      pivot: [0, 0, 0],
      rotation: [0, 0, 0],
      cubes: 1,
    },
  ];
  const accessory = {
    ...model,
    bones: [
      {
        name: "gem",
        pivot: [0, 24, 0],
        rotation: [0, 0, 0],
        cubes: [{ ...cube, from: [1, -1, 0] }],
      },
    ],
  };
  const original = samplePose(accessory);
  const parent = poses.attachmentPose(bones, {
    attachTo: "/mount/tip",
    offset: [0, 0, 1],
    rotation: [0, 90, 0],
    scale: 0.5,
  });
  const [[path, , vertices]] = samplePose(accessory, undefined, 0, parent);
  assert.equal(path, "/attachment/gem");
  // The third corner of the top quad is the minimum XYZ corner.
  close(vertices[2].slice(0, 3), [2.5, 5, 0.5]);
  close(vertices[0].slice(5), [0, 0, -1]);
  close(vertices[0].slice(3, 5), original[0][2][0].slice(3, 5));
  assert.deepEqual(samplePose(accessory), original);
  const root = poses.attachmentPose(bones, { attachTo: "/" });
  close(
    samplePose(accessory, undefined, 0, root)[0][2][2].slice(0, 3),
    [3, 4, 1],
  );
});

test("the vanilla skin occludes a hidden attachment but leaves an exposed part visible", () => {
  const base = {
    ...model,
    texture: encodePng({
      width: 1,
      height: 1,
      rgba: Buffer.from([0, 220, 0, 255]),
    }),
    bones: [
      {
        name: "head",
        pivot: [0, 24, 0],
        rotation: [0, 0, 0],
        cubes: [{ ...cube, from: [-3, -3, -3], size: [6, 6, 6] }],
      },
    ],
  };
  const host = {
    layer: "test#main",
    texture: "test",
    bytes: base.texture,
    cubes: samplePose(base),
    bones: [{ ...base.bones[0], cubes: 1, path: "/head", parent: null }],
    attachTo: "/head",
  };
  const charm = {
    ...model,
    bones: [{ ...base.bones[0], cubes: [{ ...cube, size: [2, 2, 2] }] }],
  };
  const view = { view: "front" };
  const render = (z) =>
    renderMotion(charm, view, undefined, { ...host, offset: [0, 0, z] }).png;
  assert.deepEqual(render(0), renderMotion(base, view).png);
  const visible = decodePng(render(-4));
  const center = 4 * (384 * visible.width + 384);
  assert.ok(visible.rgba[center] > 200);
  assert.ok(visible.rgba[center + 4 * 200 + 1] > 150);
});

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

test("pose bounds combine all cubes and descendants under an exact path or part", () => {
  const [body, tail] = model.bones;
  const scene = {
    ...model,
    bones: [
      body,
      { ...tail, cubes: [cube, { ...cube, from: [-2, 0, 0] }] },
      { ...tail, name: "bell", parent: "tail", pivot: [0, 3, 4] },
      { ...tail, name: "tail_hook", pivot: [50, 0, 0] },
    ],
  };
  const pose = samplePose(scene);
  for (const part of ["/body/tail", "tail"]) {
    assert.deepEqual(poseBounds(pose, part), {
      min: [-1, 20, 4],
      max: [2, 25, 12],
      center: [0.5, 22.5, 8],
      groundHeight: -1,
      cubes: 3,
    });
  }
  assert.equal(poseBounds(pose, "/").cubes, 4);
  assert.equal(poseBounds(pose, "body").cubes, 4);
  assert.equal(poseBounds(pose, "bell").cubes, 1);
  assert.equal(poseBounds(pose, "/tail"), undefined);
  assert.equal(poseBounds(pose, "tai"), undefined);
  const bent = poseBounds(samplePose(model, clip, 1), "tail");
  close(bent.min, [3, 16, -3.5]);
  close(bent.max, [5, 18, -0.5]);
  assert.equal(bent.groundHeight, 6);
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
  const image = decodePng(result.png);
  const { width, height } = image;
  assert.equal(width, height * 3);
  assert.ok(height >= 256);
  const centers = [0, 1, 2].map((i) => redCenter(image, i * height, 0, height));
  assert.ok(
    centers[1] > centers[0] + height / 4 &&
      centers[2] > centers[1] + height / 4,
  );
});

function redCenter({ width, rgba }, left, top, size) {
  const row = [];
  for (let x = 0; x < size; x++) {
    const i = ((top + size / 2) * width + left + x) * 4;
    if (rgba[i + 1] < 90) row.push(x);
  }
  assert.ok(row.length > size * 0.1);
  return (row[0] + row.at(-1)) / 2;
}

test("comparison puts the old pose first and frames matching parts across different rigs", () => {
  const revised = { ...model, bones: structuredClone(model.bones) };
  revised.bones[1].pivot[0] += 8;
  revised.bones[0].cubes.push({ ...cube, from: [200, 0, 0] });
  const options = { view: "front", focus: "TAIL" };
  const image = decodePng(renderMotion(revised, options, model).png);
  const side = image.height;
  assert.equal(image.width, side * 2);
  assert.ok(side >= 256);
  assert.ok(redCenter(image, 0, 0, side) < side / 4);
  assert.ok(redCenter(image, side, 0, side) > (side * 3) / 4);
  const renamed = { ...model, bones: structuredClone(model.bones) };
  renamed.bones[1].name = "other";
  assert.ok(renderMotion(revised, options, renamed).png.length);
  assert.throws(() => renderMotion(renamed, options, renamed), /MODEL_FOCUS/);
});

test("comparison samples both clips at the current times with old frames above new", () => {
  const move = track("position", [
    [0, 0, 0],
    [8, 0, 0],
  ]);
  const revised = {
    ...model,
    clips: [{ ...clip, length: 1, loop: false, animations: [move] }],
  };
  const slower = track("position", [
    [0, 0, 0],
    [4, 0, 0],
    [8, 0, 0],
  ]);
  const old = {
    ...model,
    clips: [{ ...clip, length: 2, loop: false, animations: [slower] }],
  };
  const result = renderMotion(revised, { view: "front", frames: 3 }, old);
  assert.deepEqual(result.times, [0, 0.5, 1]);
  const image = decodePng(result.png);
  const side = image.width / 3;
  assert.equal(image.height, 2 * side);
  const initial = redCenter(image, 0, 0, side);
  assert.equal(
    redCenter(image, 2 * side, 0, side),
    redCenter(image, side, side, side),
  );
  assert.equal(redCenter(image, 0, side, side), initial);
  assert.ok(redCenter(image, 2 * side, side, side) > initial + side / 2);
  assert.throws(
    () => renderMotion(revised, { frames: 3 }, { ...old, clips: [] }),
    /MODEL_ANIMATION/,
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
