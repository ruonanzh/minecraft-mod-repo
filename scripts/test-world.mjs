import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, writeFile, readFile, cp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  NbtFile,
  NbtTag,
  NbtRegion,
  NbtChunk,
  Structure,
} from "../vendor/structure/lodestone.mjs";
import { importTestExtension } from "./extension-test-stubs.mjs";

function nbt(s, compression = "gzip") {
  return new NbtFile("", NbtTag.fromString(s), compression);
}

async function setup(t) {
  const cwd = await mkdtemp(join(tmpdir(), "mc terrain "));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const gameDir = join(cwd, "play"),
    launcherRoot = join(cwd, "launcher");
  const modPath = join(cwd, "your_mods", "build");
  await mkdir(modPath, { recursive: true });
  const state = { binding: { gameDir, launcherRoot } };
  await writeFile(join(cwd, ".gamer-agent.local.json"), JSON.stringify(state));
  const save = join(gameDir, "saves", "Forest 1"),
    reg = join(save, "region");
  await mkdir(reg, { recursive: true });
  const level = nbt(
    '{Data:{LevelName:"Valley",DataVersion:3955,Version:{Name:"1.21.1",Id:3955},SpawnX:1,SpawnY:64,SpawnZ:2,Player:{Pos:[1.5d,65.0d,0.2d],Dimension:"minecraft:overworld"}}}',
  );
  await writeFile(join(save, "level.dat"), level.write());
  const chunk = nbt(
    '{Status:"minecraft:full",DataVersion:3955,xPos:0,zPos:0,sections:[{Y:4b,block_states:{palette:[{Name:"minecraft:stone"}]}}],block_entities:[]}',
    "zlib",
  );
  const region = new NbtRegion([NbtChunk.create(0, 0, chunk)]);
  const source = join(reg, "r.0.0.mca");
  const original = Buffer.from(region.write());
  await writeFile(source, original);
  const ctx = {
    cwd,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath } },
      ],
    },
  };
  const tools = {};
  for (const f of [
    "inspect-world",
    "preview-structure",
    "render-structure-card",
  ]) {
    (await importTestExtension("../.pi/extensions/" + f + ".ts")).default({
      registerTool(tool) {
        tools[tool.name] = (p) =>
          tool.execute("test", p, undefined, undefined, ctx);
      },
    });
  }
  return { cwd, save, source, original, modPath, tools, ctx };
}

const box = { world: "instance/Forest 1", from: [0, 64, 0], to: [7, 66, 6] };
test("world discovery and pre-proposal reads do not need a mod, launcher installation or write access to a save", async (t) => {
  const { tools, ctx, source, original, cwd } = await setup(t);
  ctx.sessionManager.getEntries = () => [];
  const run = tools.inspect_world;
  const list = await run({ action: "list" });
  assert.match(list.content[0].text, /PASS.*1/);
  assert.match(list.content[0].text, /instance\/Forest 1.*Valley.*1\.21\.1/);
  assert.deepEqual(list.structuredContent.worlds[0].player, [1, 65, 0]);
  const area = await run({ action: "region", ...box });
  assert.equal(area.structuredContent.blocks, 168);
  const shot = await run({ action: "preview", ...box });
  assert.equal(shot.content[1].type, "image");
  assert.deepEqual(shot.structuredContent.image, shot.content[1]);
  await assert.rejects(run({ action: "extract", ...box }), /NO_BOUND_MOD/);
  await assert.rejects(
    run({ action: "region", ...box, world: "instance/../Forest 1" }),
    /WORLD_/,
  );
  const missing = await run({ action: "extract", ...box, to: [19, 65, 6] });
  assert.match(missing.content[0].text, /^PARTIAL[\s\S]*NEXT:/);
  assert.equal(missing.structuredContent.path, undefined);
  assert.deepEqual(await readFile(source), original);
  await writeFile(join(cwd, ".gamer-agent.local.json"), "{}");
  assert.match(
    (await run({ action: "list" })).content[0].text,
    /^FAIL[\s\S]*NEXT:/,
  );
});

test("identical world names stay distinct across sources and dimensions", async (t) => {
  const { tools, cwd, save } = await setup(t);
  const run = tools.inspect_world;
  const other = join(cwd, "launcher/saves/Forest 1");
  await cp(save, other, { recursive: true });
  await cp(join(save, "region"), join(other, "DIM-1/region"), {
    recursive: true,
  });
  const { worlds } = (await run({ action: "list" })).structuredContent;
  assert.deepEqual(
    worlds.map((w) => w.id),
    ["instance/Forest 1", "launcher/Forest 1"],
  );
  assert.deepEqual(worlds[1].dimensions, ["overworld", "the_nether"]);
  const slice = { ...box, action: "region", dimension: "minecraft:the_nether" };
  assert.match((await run(slice)).content[0].text, /^FAIL[\s\S]*NEXT:/);
  const read = await run({ ...slice, world: worlds[1].id });
  assert.equal(read.structuredContent.blocks, 168);
  await writeFile(
    join(other, "level.dat"),
    nbt('{Data:{LevelName:"Old",DataVersion:3465}}').write(),
  );
  assert.match(
    (await run({ ...slice, world: worlds[1].id })).content[0].text,
    /^FAIL.*3465[\s\S]*NEXT:/,
  );
  assert.match(
    (await run({ ...box, action: "region" })).content[0].text,
    /^PASS/,
  );
});

async function placed(t) {
  const env = await setup(t);
  const { tools, modPath } = env;
  const run = tools.inspect_world;
  await assert.rejects(
    run({ action: "extract", ...box, out: "../unsafe.nbt" }),
    /STRUCTURE_PATH|WORLD_PATH/,
  );
  const result = await run({
    action: "extract",
    ...box,
    from: box.to,
    to: box.from,
    out: ".preview/site.nbt",
  });
  assert.equal(
    result.structuredContent.path,
    "your_mods/build/.preview/site.nbt",
    result.content[0].text,
  );
  const file = join(modPath, ".preview/site.nbt");
  const bytes = await readFile(file);
  assert.deepEqual(
    Structure.fromNbt(NbtFile.read(bytes).root).getSize(),
    [8, 3, 7],
  );
  const building = new Structure([2, 1, 1]);
  building.addBlock([0, 0, 0], "minecraft:oak_planks");
  building.addBlock([1, 0, 0], "minecraft:gold_block");
  await writeFile(
    join(modPath, "pier.nbt"),
    building.writeNbt({ dataVersion: 3955 }),
  );
  const opts = {
    input: "pier.nbt",
    terrain: result.structuredContent.path,
    at: [1, 65, 2],
    rotation: 90,
  };
  return { ...env, opts, file, bytes };
}

test("terrain and building stay separate, with shared preview and card coverage at world coordinates", async (t) => {
  const { tools, opts, file, bytes, cwd } = await placed(t);
  const card = (p) =>
    tools.render_structure_card({ name: "Pier", ...opts, ...p });
  const result = await card();
  assert.equal(result.details.stats.replaced, 2);
  assert.match(result.content[0].text, /minecraft:stone/);
  const page = await readFile(join(cwd, result.details.path), "utf8");
  assert.match(page, /data-site=/);
  assert.match(page, /<small>instance\/Forest 1 .*overworld<\/small>/);
  const image = await tools.preview_structure(opts);
  assert.deepEqual(image.details.stats, result.details.stats);
  assert.equal(image.content[1].mimeType, "image/png");
  assert.equal((await card({ at: [1, 65, 6] })).details.stats.outside, 1);
  await assert.rejects(card({ terrain: "pier.nbt" }), /TERRAIN/);
  await assert.rejects(card({ rotation: 45 }), /ROTATION/);
  await assert.rejects(card({ at: undefined }), /SITE|PLACEMENT/);
  await assert.rejects(card({ terrain: "../mine.nbt" }), /STRUCTURE_PATH/);
  assert.deepEqual(await readFile(file), bytes);
});

test("placement card moves, rotates, compares, persists site controls and keeps the NBT intact", async (t) => {
  const { tools, opts, cwd, file, bytes } = await placed(t);
  const card = await tools.render_structure_card({
    ...opts,
    name: "家门口",
    lang: "zh-CN",
  });
  const html = await readFile(join(cwd, card.details.path), "utf8");
  const { chromium } = createRequire(
    new URL("../../pi-desktop/package.json", import.meta.url),
  )("playwright-core");
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.context().setOffline(true);
  page.setDefaultTimeout(9000);
  await page.goto(
    new URL("../editors/minecraft_mod_page/index.html", import.meta.url).href,
  );
  await page.evaluate(
    ({ html, path }) => {
      window.content = html;
      addEventListener("message", ({ data: m }) => {
        if (m.type === "editor:readFile")
          postMessage(
            {
              type: "editor:fileContent",
              requestId: m.requestId,
              data: window.content,
              revision: "r1",
            },
            "*",
          );
        if (m.type === "editor:save") {
          window.content = m.data;
          postMessage(
            { type: "editor:saved", requestId: m.requestId, revision: "r2" },
            "*",
          );
        }
      });
      window.start = () =>
        postMessage(
          { type: "editor:init", writable: true, file: { path } },
          "*",
        );
      window.start();
    },
    { html, path: card.details.path },
  );
  const canvas = page.locator("[data-ready=true] canvas");
  await canvas.waitFor();
  const read = () => page.locator("[name=siteX]").inputValue();
  assert.equal(await read(), "1");
  await page.locator("[data-view=up]").click();
  assert.equal(await page.locator("[name=siteY]").inputValue(), "66");
  const shot = () => canvas.evaluate((el) => el.toDataURL());
  const overlay = await shot();
  const compare = page.locator("[data-view=compare]");
  await compare.click();
  assert.equal(await compare.getAttribute("aria-pressed"), "true");
  assert(
    (await shot()) !== overlay,
    "The original terrain hides the template.",
  );
  await compare.click();
  assert(
    (await shot()) === overlay,
    "Returning to placement preserves the camera and geometry.",
  );
  await page.locator("[data-view=turn]").click();
  assert.equal(await page.locator("[name=siteRotation]").inputValue(), "180");
  assert(
    (await shot()) !== overlay,
    "Turning the template changes the rendered blocks.",
  );
  await page.locator("[data-view=move]").click();
  await canvas.hover();
  await page.mouse.down();
  const pos = await canvas.boundingBox();
  await page.mouse.move(pos.x + pos.width / 2 + 115, pos.y + pos.height / 2, {
    steps: 4,
  });
  await page.mouse.up();
  const moved = await read();
  assert.notEqual(moved, "1");
  assert(Number.isInteger(+moved));
  await page.locator("#save").click();
  await page.waitForFunction(() => window.content.includes('"siteRotation"'));
  await page.evaluate(() => window.start());
  await canvas.waitFor();
  assert.equal(await read(), moved);
  assert.equal(await page.locator("[name=siteRotation]").inputValue(), "180");
  assert.deepEqual(await readFile(file), bytes);
});
