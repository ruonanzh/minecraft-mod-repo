import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { importTestExtension } from "./extension-test-stubs.mjs";
import { decodePng, encodePng } from "../.pi/lib/png.ts";

const local = "src/main/resources/assets/tea/models/block/pot.json";
const input = "your_mods/kitchen/" + local;
const directions = ["north", "south", "west", "east", "up", "down"];
const faces = Object.fromEntries(
  directions.map((dir) => [
    dir,
    { texture: dir === "down" ? "#base" : "#body" },
  ]),
);
const model = {
  textures: { base: "tea:block/clay", body: "tea:block/jade" },
  elements: [{ from: [2, 3, 4], to: [14, 10, 13], faces }],
};
async function fixture(t) {
  const cwd = await mkdtemp(join(tmpdir(), "model-tool-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const modPath = join(cwd, "your_mods/kitchen");
  const assets = join(modPath, "src/main/resources/assets/tea");
  await mkdir(join(assets, "models/block"), { recursive: true });
  await mkdir(join(assets, "textures/block"), { recursive: true });
  const put = (data) => writeFile(join(cwd, input), JSON.stringify(data));
  await put(model);
  for (const [id, color] of [
    ["clay", [250, 0, 0, 255]],
    ["jade", [0, 220, 0, 255]],
  ]) {
    await writeFile(
      join(assets, "textures/block", id + ".png"),
      encodePng({ width: 1, height: 1, rgba: Buffer.from(color) }),
    );
  }
  const ctx = {
    cwd,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath } },
      ],
    },
  };
  let tool;
  (await importTestExtension("../.pi/extensions/preview-model.ts")).default({
    registerTool: (t) => (tool = t),
  });
  assert.equal(tool.name, "preview_model");
  const run = (params = {}, session = ctx) =>
    tool.execute("test", { input, ...params }, undefined, undefined, session);
  return { cwd, assets, run, put, modPath, tool };
}
const named = {
  ...model,
  elements: [
    { name: "Knob_Left", from: [1, 12, 4], to: [2, 13, 5], faces },
    { name: "red_KNOB", from: [3, 12, 4], to: [4, 13, 5], faces },
    { from: [12, 1, 4], to: [13, 2, 5], faces },
  ],
};
function greenBounds(result, x0 = 0, y0 = 0, size = 768) {
  const { rgba, width } = decodePng(
    Buffer.from(result.structuredContent.image.data, "base64"),
  );
  let left = size,
    right = -1,
    top = size,
    bottom = -1;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = ((y0 + y) * width + x0 + x) * 4;
      if (rgba[i + 1] <= rgba[i] + 50) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  assert.ok(right >= left && bottom >= top, "visible parts");
  assert.ok(Math.abs(left + right + 1 - size) < 4, "centered horizontally");
  assert.ok(Math.abs(top + bottom + 1 - size) < 4, "centered vertically");
  assert.ok(Math.max(right - left, bottom - top) > size * 0.7, "enlarged");
  assert.ok(
    Math.min(left, top, size - 1 - right, size - 1 - bottom) > 0,
    "fits",
  );
}
test("entity drafts expose clips, links and a sampled image to the parent and artist", async (t) => {
  const { run, cwd, modPath, tool } = await fixture(t);
  const name = "your_mods/kitchen/art/crane.bbmodel";
  const file = join(cwd, name);
  await mkdir(join(modPath, "art"));
  const texture = encodePng({
    width: 16,
    height: 16,
    rgba: Buffer.alloc(16 * 16 * 4, 245),
  });
  const draft = {
    meta: {
      format_version: "5.0",
      model_format: "modded_entity",
      box_uv: true,
    },
    name: "crane",
    resolution: { width: 16, height: 16 },
    groups: [{ uuid: "head", name: "head", origin: [0, 5, 0] }],
    outliner: [{ uuid: "head", children: ["beak"] }],
    elements: [
      {
        uuid: "beak",
        type: "cube",
        name: "beak",
        from: [-1, 4, -4],
        to: [1, 6, 0],
        uv_offset: [0, 0],
        box_uv: true,
      },
    ],
    textures: [
      {
        name: "blue.png",
        source: "data:image/png;base64," + texture.toString("base64"),
      },
    ],
    animations: [
      {
        name: "peck",
        length: 1,
        loop: "loop",
        animators: {
          head: {
            type: "bone",
            keyframes: [0, 1].map((time) => ({
              time,
              channel: "rotation",
              interpolation: "linear",
              data_points: [{ x: time * 80, y: 0, z: 0 }],
            })),
          },
        },
      },
    ],
  };
  await writeFile(file, JSON.stringify(draft));
  const rest = await run({ input: "art/crane.bbmodel" });
  for (const arg of ["animation", "time", "frames"])
    assert.equal(tool.parameters[arg].kind, "Optional");
  assert.match(rest.structuredContent.message, /peck.*1s/);
  assert.ok(rest.structuredContent.message.includes(name));
  assert.match(rest.structuredContent.message, /\.\.\/art\/crane\.bbmodel/);
  assert.equal(rest.details.view, "four");
  const parentSession = join(cwd, "parent.jsonl");
  await writeFile(
    parentSession,
    JSON.stringify({ type: "custom", customType: "mod", data: { modPath } }),
  );
  const artist = {
    cwd,
    sessionManager: {
      getEntries: () => [],
      getHeader: () => ({ parentSession }),
    },
  };
  const out = "your_mods/kitchen/.preview/crane.png";
  const frames = await run(
    { input: name, animation: "peck", frames: 4, focus: "head", out },
    artist,
  );
  assert.equal(frames.structuredContent.out, out);
  assert.ok(frames.content[0].text.includes(out));
  assert.ok(frames.content[0].text.includes("../art/crane.bbmodel"));
  assert.equal(
    (await readFile(join(cwd, out))).toString("base64"),
    frames.structuredContent.image.data,
  );
  assert.deepEqual(frames.details.times, [0, 0.25, 0.5, 0.75]);
  assert.equal(frames.details.view, "perspective");
  assert.deepEqual(frames.content[1], frames.structuredContent.image);
  const pic = decodePng(Buffer.from(frames.content[1].data, "base64"));
  assert.ok(pic.width * pic.height >= 4 * 256 * 256);
  const args = { input: name, animation: "peck", time: 0.5, view: "right" };
  const frame = await run(args);
  const prior = "art/prior.bbmodel";
  await writeFile(join(modPath, prior), JSON.stringify(draft));
  const paired = await run({ ...args, compare: prior }, artist);
  assert.match(
    paired.structuredContent.message,
    /Comparison: .*prior\.bbmodel.*left: earlier, right: current/,
  );
  assert.equal(tool.parameters.compare.kind, "Optional");
  const pair = decodePng(
    Buffer.from(paired.structuredContent.image.data, "base64"),
  );
  assert.deepEqual([pair.width, pair.height], [1536, 768]);
  const both = await run({
    input: name,
    compare: "your_mods/kitchen/art/prior.bbmodel",
    animation: "peck",
    frames: 2,
  });
  assert.match(both.structuredContent.message, /top: earlier, bottom: current/);
  await assert.rejects(
    run({ ...args, compare: "../other/not-mine.bbmodel" }),
    /MODEL_PATH/,
  );
  await assert.rejects(run({ ...args, compare: local }), /MODEL_COMPARE/);
  await assert.rejects(run({ input: local, compare: prior }), /MODEL_COMPARE/);
  assert.notEqual(
    frame.content[1].data,
    (await run({ ...args, time: 0 })).content[1].data,
  );
  const png = join(modPath, "motion.png");
  const log = execFileSync(
    process.execPath,
    [
      resolve("tools/model/preview.ts"),
      name,
      "--animation",
      "peck",
      "--view",
      "right",
      "--time",
      "0.5",
      "--out",
      png,
    ],
    { cwd, encoding: "utf8" },
  );
  assert.match(log, /peck/);
  assert.equal((await readFile(png)).toString("base64"), frame.content[1].data);
  assert.equal(await readFile(file, "utf8"), JSON.stringify(draft));
  await assert.rejects(run({ ...args, animation: "jump" }), /MODEL_.*jump/);
  await assert.rejects(run({ input: name, frames: 9 }), /MODEL_/);
  await assert.rejects(run({ ...args, frames: 2 }), /MODEL_/);
  await assert.rejects(
    run({ input: "your_mods/other/art/bird.bbmodel" }),
    /MODEL_PATH/,
  );
  await assert.rejects(run({ input: "../other/a.bbmodel" }), /MODEL_PATH/);
  await assert.rejects(
    run({ input: name, entity: "minecraft:wolf" }),
    /MODEL_/,
  );
  await assert.rejects(run({ animation: "peck" }), /MODEL_/);
});
test("preview_model saves the returned PNG only on request and can replace it", async (t) => {
  const { run, modPath, tool } = await fixture(t);
  const out = ".preview/views/model.png";
  const target = join(modPath, out);
  const first = await run();
  assert.equal(first.structuredContent.out, undefined);
  await assert.rejects(readFile(target), { code: "ENOENT" });
  const saved = await run({ out });
  assert.equal(saved.structuredContent.out, "your_mods/kitchen/" + out);
  assert.equal(tool.parameters.out.kind, "Optional");
  assert.equal(tool.outputSchema.out.kind, "Optional");
  assert.equal(saved.content[0].text, saved.structuredContent.message);
  assert.equal(saved.content[1].data, first.content[1].data);
  assert.equal(
    (await readFile(target)).toString("base64"),
    first.content[1].data,
  );
  const next = await run({ out, view: "front" });
  assert.notEqual(next.content[1].data, saved.content[1].data);
  assert.equal(
    (await readFile(target)).toString("base64"),
    next.content[1].data,
  );
  await assert.rejects(run({ out, focus: "absent" }), /MODEL_FOCUS/);
  assert.equal(
    (await readFile(target)).toString("base64"),
    next.content[1].data,
  );
});

test("preview_model rejects non-PNG and cross-project outputs", async (t) => {
  const { run } = await fixture(t);
  for (const out of [
    "../other/test.png",
    "your_mods/other/test.png",
    "test.json",
  ])
    await assert.rejects(run({ out }), /ART_PATH: out .*NEXT:/s);
});

test("four views fit a whole block and enlarge a small model without cropping", async (t) => {
  const { run, put } = await fixture(t);
  for (const [from, to] of [
    [
      [0, 0, 0],
      [16, 16, 16],
    ],
    [
      [6, 0, 5],
      [10, 4, 9],
    ],
  ]) {
    await put({ ...model, elements: [{ from, to, faces }] });
    const result = await run();
    for (const x of [0, 512])
      for (const y of [0, 512]) greenBounds(result, x, y, 512);
  }
});
test("focus frames all matching names together and preserves normal previews", async (t) => {
  const { run, put, tool } = await fixture(t);
  await put(named);
  const before = await run({ view: "front" });
  const result = await run({ focus: " kNoB ", view: "front" });
  greenBounds(result);
  assert.match(result.structuredContent.message, /matches=2/);
  assert.equal(result.details.chat, before.details.chat);
  assert.equal(tool.parameters.focus.kind, "Optional");
  assert.deepEqual(
    (await run({ view: "front" })).structuredContent,
    before.structuredContent,
  );
  const sheet = await run({ focus: "Knob_Left" });
  for (const x of [0, 512])
    for (const y of [0, 512]) greenBounds(sheet, x, y, 512);
});
test("focus follows rotated faces and leaves the surrounding model visible", async (t) => {
  const { put, run } = await fixture(t);
  const red = Object.fromEntries(
    directions.map((dir) => [dir, { texture: "#base" }]),
  );
  await put({
    ...model,
    elements: [
      {
        name: "提手",
        from: [1, 10, 4],
        to: [5, 11, 5],
        faces,
        rotation: { axis: "z", angle: 45, origin: [1, 10, 4] },
      },
      { from: [0, 0, 7], to: [16, 16, 8], faces: red },
    ],
  });
  const result = await run({ view: "front", focus: "手" });
  greenBounds(result);
  const { rgba } = decodePng(
    Buffer.from(result.structuredContent.image.data, "base64"),
  );
  const corner = (30 * 768 + 30) * 4;
  assert.ok(
    rgba[corner] > rgba[corner + 1] + 100,
    "red backing remains visible",
  );
});
test("focus handles blank names, no matches and inherited elements in CLI", async (t) => {
  const { cwd, run, put, assets } = await fixture(t);
  await assert.rejects(run({ focus: " " }), /MODEL_FOCUS/);
  await assert.rejects(run({ focus: "handle" }), /MODEL_FOCUS.*handle/);
  await writeFile(
    join(assets, "models/block/base.json"),
    JSON.stringify(named),
  );
  await put({ parent: "tea:block/base" });
  await assert.rejects(run({ focus: "lid" }), /MODEL_FOCUS.*lid.*Knob_Left/);
  const cmd = resolve(import.meta.dirname, "../tools/model/preview.ts");
  const out = execFileSync(
    process.execPath,
    [cmd, input, "--focus", "red", "--view", "front", "--out", "detail.png"],
    { cwd, encoding: "utf8" },
  );
  assert.match(out, /matches=1/);
  const result = await run({ focus: "red", view: "front" });
  greenBounds(result);
  assert.equal(
    (await readFile(join(cwd, "detail.png"))).toString("base64"),
    result.structuredContent.image.data,
  );
});
test("a model artist can inspect the parent's model and matching textures", async (t) => {
  const { cwd, run, modPath } = await fixture(t);
  const parentSession = join(cwd, "parent.jsonl");
  await writeFile(
    parentSession,
    JSON.stringify({ type: "custom", customType: "mod", data: { modPath } }),
  );
  const child = {
    cwd,
    sessionManager: {
      getEntries: () => [],
      getHeader: () => ({ parentSession }),
    },
  };
  const params = { view: "front" };
  assert.deepEqual(
    (await run(params, child)).structuredContent,
    (await run(params)).structuredContent,
  );
});
test("four views and single bottom return pixels in Code Mode and share one editable model with both links", async (t) => {
  const { cwd, run, modPath } = await fixture(t);
  const original = await readFile(join(cwd, input));
  const files = await readdir(modPath, { recursive: true });
  const result = await run({ name: "茶壶模型" });
  assert.equal(result.details.view, "four");
  const { message, image } = result.structuredContent;
  assert.match(message, /^PASS/);
  assert.ok(message.includes("[茶壶模型](" + input + ")"));
  assert.ok(message.includes('<a href="../' + local + '">茶壶模型</a>'));
  assert.deepEqual(result.content[1], image);
  const png = decodePng(Buffer.from(image.data, "base64"));
  assert.deepEqual([png.width, png.height], [1024, 1024]);
  for (const view of [
    "front",
    "back",
    "left",
    "right",
    "top",
    "bottom",
    "perspective",
  ]) {
    const single = await run({ input: local, view });
    assert.equal(single.details.view, view);
    const pixels = decodePng(
      Buffer.from(single.structuredContent.image.data, "base64"),
    );
    assert.deepEqual([pixels.width, pixels.height], [768, 768]);
    const i = (384 * 768 + 384) * 4;
    if (view === "bottom") assert.ok(pixels.rgba[i] > pixels.rgba[i + 1]);
    else assert.ok(pixels.rgba[i + 1] > pixels.rgba[i]);
  }
  assert.deepEqual(await readdir(modPath, { recursive: true }), files);
  assert.deepEqual(await readFile(join(cwd, input)), original);
});
test("local parent and child texture overrides, missing PNG and wrong project", async (t) => {
  const { run, assets, put } = await fixture(t);
  const base = await run();
  await put({ ...model, parent: "minecraft:block/block" });
  const displayed = await run();
  assert.deepEqual(displayed.details.missing, []);
  assert.equal(
    displayed.structuredContent.image.data,
    base.structuredContent.image.data,
  );
  await writeFile(
    join(assets, "models/block/base.json"),
    JSON.stringify(model),
  );
  await put({ parent: "tea:block/base" });
  assert.equal(
    (await run()).structuredContent.image.data,
    base.structuredContent.image.data,
  );
  await put({ parent: "tea:block/base", textures: { body: "tea:block/gone" } });
  const missing = await run();
  assert.match(
    missing.structuredContent.message,
    /^PARTIAL[\s\S]*tea:block\/gone[\s\S]*NEXT/,
  );
  await assert.rejects(
    run({ input: "your_mods/another/" + local }),
    /MODEL_PATH/,
  );
  await assert.rejects(run({ input: "../another/" + local }), /MODEL_PATH/);
  await assert.rejects(run({ view: "fish" }), /MODEL_VIEW/);
});
test("CLI exports a preview and both link forms for the source JSON", async (t) => {
  const { cwd } = await fixture(t);
  const cmd = resolve(import.meta.dirname, "../tools/model/preview.ts");
  const out = execFileSync(
    process.execPath,
    [cmd, input, "--view", "bottom", "--name", "Tea pot", "--out", "pot.png"],
    { cwd, encoding: "utf8" },
  );
  assert.ok(out.includes("[Tea pot](" + input + ")"));
  assert.ok(out.includes('<a href="../' + local + '">Tea pot</a>'));
  assert.equal(decodePng(await readFile(join(cwd, "pot.png"))).width, 768);
});
