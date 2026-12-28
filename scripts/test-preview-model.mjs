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
  return { cwd, assets, run, put, modPath };
}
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
  assert.deepEqual([png.width, png.height], [768, 768]);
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
