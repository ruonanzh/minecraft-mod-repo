import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, writeFile, readFile, cp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  NbtFile,
  NbtString,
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
    "inspect-structure",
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

async function crossing(t) {
  const { tools, modPath } = await setup(t);
  const land = new Structure([7, 4, 3]);
  for (const x of [0, 1, 5, 6]) land.addBlock([x, 0, 1], "minecraft:stone");
  const root = land.toNbt({ dataVersion: 3955 });
  const info = {
    world: "instance/Forest 1",
    dimension: "overworld",
    origin: [-21, 64, 7],
  };
  root.set("pi_site", new NbtString(JSON.stringify(info)));
  await writeFile(
    join(modPath, "land.nbt"),
    new NbtFile("", root, "gzip").write(),
  );
  const bridge = new Structure([1, 1, 3]);
  for (let z = 0; z < 3; z++)
    bridge.addBlock([0, 0, z], "minecraft:oak_planks");
  const input = "bridge.nbt";
  await writeFile(join(modPath, input), bridge.writeNbt({ dataVersion: 3955 }));
  const site = { terrain: "land.nbt", at: [-19, 64, 8], rotation: 90 };
  const read = async (p) =>
    (await tools.inspect_structure({ input, site, ...p })).structuredContent;
  return { read, site, tools, modPath };
}

test("site cutaways hide snapshot-local blocks after rotation without changing placement effects", async (t) => {
  const { tools, site } = await crossing(t);
  const p = { input: "bridge.nbt", ...site, view: "overview" };
  const full = await tools.preview_structure(p);
  const cut = await tools.preview_structure({
    ...p, hide: [{ from: [2, 0, 1], to: [4, 0, 1] }],
  });
  assert(cut.structuredContent.image.data !== full.structuredContent.image.data);
  assert.deepEqual(cut.structuredContent.changes, full.structuredContent.changes);
  assert.deepEqual(cut.structuredContent.stats, full.structuredContent.stats);
});
test("inspect_structure site reads the rotated building and terrain in world coordinates", async (t) => {
  const { read, site } = await crossing(t);
  const summary = await read({});
  assert.deepEqual(summary.size, [7, 4, 3]);
  assert.deepEqual(summary.origin, [-21, 64, 7]);
  assert.deepEqual(summary.materials, {
    "minecraft:stone": 4,
    "minecraft:oak_planks": 3,
  });
  const q = await read({
    action: "query",
    from: [-20, 64, 8],
    to: [-19, 64, 8],
  });
  assert.deepEqual(q.runs, [
    { from: [-20, 64, 8], to: [-20, 64, 8], state: "minecraft:stone" },
    { from: [-19, 64, 8], to: [-19, 64, 8], state: "minecraft:oak_planks" },
  ]);
  const section = await read({ action: "slice", axis: "z", at: 8 });
  assert.equal(section.grid.firstColumn, -21);
  assert.equal(section.grid.firstRow, 67);
  assert.equal(section.grid.rows.at(-1), "AABBBAA");
  const h = await read({
    action: "heightmap",
    from: [-20, 64, 7],
    to: [-19, 67, 8],
  });
  assert.deepEqual(h.heightmap.heights, [
    [null, null],
    [64, 64],
  ]);
  assert.deepEqual(h.heightmap.from, [-20, 64, 7]);
  assert.deepEqual(h.heightmap.to, [-19, 67, 8]);
  assert.deepEqual([h.grid.firstRow, h.grid.firstColumn], [7, -20]);
  assert.match(h.message, /World heights by row/);
  assert.doesNotMatch(h.message, /Add the origin/);
  const path = {
    action: "reachability",
    start: [-21, 65, 8],
    targets: [[-15, 65, 8]],
  };
  assert.deepEqual((await read(path)).targets, [
    { position: [-15, 65, 8], reachable: true },
  ]);
  const moved = await read({ ...path, site: { ...site, at: [-18, 64, 8] } });
  assert.deepEqual(moved.targets[0].nearestReachable, [-20, 65, 8]);
  assert.match(moved.message, /nearest \[-20,65,8\]/);
  const clipped = await read({ site: { ...site, at: [-16, 64, 8] } });
  assert.equal(clipped.outside, 1);
  assert.match(clipped.message, /1 outside/);
  assert.equal((await read({ site: undefined })).count, 3);
});

test("inspect_structure site rejects invalid placement and reports actual world bounds", async (t) => {
  const { read, site } = await crossing(t);
  await assert.rejects(read({ site: {} }), /STRUCTURE_SITE/);
  await assert.rejects(
    read({ site: { ...site, terrain: "../land.nbt" } }),
    /STRUCTURE_PATH/,
  );
  await assert.rejects(
    read({ site: { ...site, rotation: 45 } }),
    /STRUCTURE_ROTATION/,
  );
  await assert.rejects(
    read({ site: { ...site, terrain: "bridge.nbt" } }),
    /STRUCTURE_TERRAIN/,
  );
  await assert.rejects(
    read({ action: "query", pos: [0, 0, 0] }),
    /STRUCTURE_RANGE.*\[-21,64,7\].*\[-15,67,9\]/,
  );
  await assert.rejects(
    read({ action: "reachability", start: [0, 0, 0], targets: [[-15, 65, 8]] }),
    /STRUCTURE_REACHABILITY.*\[-21,64,7\].*\[-15,67,9\]/,
  );
});

test("preview_structure exposes only changed states in world coordinates in Code Mode", async (t) => {
  const { tools, modPath, site } = await crossing(t);
  const build = new Structure([1, 1, 7]);
  for (const [z, id] of [
    "dirt",
    "structure_void",
    "oak_log",
    "air",
    "stone",
    "air",
    "gold_block",
  ].entries())
    build.addBlock(
      [0, 0, z],
      "minecraft:" + id,
      id === "oak_log" ? { axis: "x" } : {},
    );
  await writeFile(
    join(modPath, "mixed.nbt"),
    build.writeNbt({ dataVersion: 3955 }),
  );
  const p = { input: "mixed.nbt", ...site, at: [-22, 64, 8] };
  const shot = await tools.preview_structure(p);
  const { stats, changes, message, image } = shot.structuredContent;
  assert.deepEqual(stats, shot.details.stats);
  assert.deepEqual(
    [stats.filled, stats.cleared, stats.unchanged, stats.outside],
    [1, 1, 2, 1],
  );
  assert.deepEqual(changes, [
    { pos: [-16, 64, 8], before: "minecraft:stone", after: "minecraft:dirt" },
    {
      pos: [-18, 64, 8],
      before: "minecraft:air",
      after: "minecraft:oak_log[axis=z]",
    },
    { pos: [-21, 64, 8], before: "minecraft:stone", after: "minecraft:air" },
  ]);
  assert.doesNotMatch(message, /minecraft:oak_log/);
  assert.equal(image.mimeType, "image/png");
  const cached = await tools.preview_structure(p);
  assert.equal(cached.details.reused, true);
  assert.deepEqual(cached.structuredContent.changes, changes);
  assert.equal(
    (await tools.preview_structure({ input: p.input })).structuredContent
      .changes,
    undefined,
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
