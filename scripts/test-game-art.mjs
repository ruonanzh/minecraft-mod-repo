import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { createHash } from "node:crypto";
import { zip } from "./mod-artifact-fixture.mjs";
import { importTestExtension } from "./extension-test-stubs.mjs";
import { setGameDir } from "../.pi/lib/game-paths.ts";
import { encodePng, decodePng } from "../.pi/lib/png.ts";
import { registerHooks } from "node:module";

const mockReport = `
  import { appendFileSync, readFileSync } from "node:fs";
  import { join } from "node:path";
  export async function generateBlockReport({ launcherRoot }) {
    appendFileSync(join(launcherRoot, "calls"), "1");
    return JSON.parse(readFileSync(join(launcherRoot, "report.json"), "utf8"));
  }`;
const hook = registerHooks({
  resolve(name, ctx, next) {
    if (name === "./entity-layers.ts") {
      const mock = `
        export async function entityLayerData() {
          const layers = await entityLayers();
          const bones = Object.fromEntries(Object.keys(layers).map(id => [id, [
            {name:"root",path:"/",parent:null,pivot:[0,0,0],rotation:[0,0,0],cubes:0},
            {name:"mount",path:"/mount",parent:"/",pivot:[1,2,3],rotation:[10,20,30],cubes:0},
          ]]));
          return {layers,bones};
        }
        export async function entityLayers() {
          const quad = [[0,0,0,0,0,0,0,-1],[0,1,0,0,1,0,0,-1],
            [1,1,0,1,1,0,0,-1],[1,0,0,1,0,0,0,-1]];
          const turned = quad.map(([x,y,z,u,v,...n]) => [x,y,z,(36-v*6)/64,(20+u*9)/32,...n]);
          const mirrored = quad.map(([x,y,z,u,v,...n]) => [x+1,y,z,(36+v*6)/64,(20+u*9)/32,...n]);
          return {"minecraft:wolf#main":[["/head",0,quad],["/head",1,quad]],
            "minecraft:panels#main":[["/a",0,turned],["/b",0,mirrored]],
            "minecraft:coat#main":[
              ["/outer",0,quad.map(([x,y,z,u,v,...n])=>[x,y,z-0.02,u/2,v,...n])],
              ["/inner",0,quad.map(([x,y,z,u,v,...n])=>[x,y,z,(1+u)/2,v,...n])]],
            "minecraft:thin#main":[["/a",0,quad.map(p=>p.map((x,i)=>i===3?0:x))],
              ["/b",0,quad.map(p=>p.map((x,i)=>i===3?x-1/3:x))]]};
        }`;
      return {
        url: "data:text/javascript," + encodeURIComponent(mock),
        shortCircuit: true,
      };
    }
    if (
      ctx.parentURL?.endsWith("/block-states.ts") &&
      name === "./block-report.ts"
    )
      return {
        url: "data:text/javascript," + encodeURIComponent(mockReport),
        shortCircuit: true,
      };
    return next(name, ctx);
  },
});
test.after(() => hook.deregister());

const hash = (b) => createHash("sha1").update(b).digest("hex");
const pixels = (width, rgba) =>
  encodePng({
    width,
    height: rgba.length / 4 / width,
    rgba: Buffer.from(rgba),
  });
const sample = pixels(3, [255, 0, 0, 255, 255, 0, 0, 128, 99, 99, 99, 255]);
function put(f, b) {
  fs.mkdirSync(dirname(f), { recursive: true });
  fs.writeFileSync(f, b);
}
async function setup(t, kind = "find", extra = {}, data = {}) {
  const cwd = fs.mkdtempSync(join(tmpdir(), "mc-art-index-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const mod = join(cwd, "your_mods/demo"),
    root = join(cwd, "launcher"),
    base = "1.21.1";
  put(join(mod, "a.png"), sample);
  const parts = {
    "lang/en_us.json": JSON.stringify({
      "item.minecraft.ruby": "Red Ruby",
      "item.minecraft.gem": "Ruby Gem",
      "block.minecraft.end": "End",
      "block.minecraft.pillar": "Oak Pillar",
    }),
    "textures/item/ruby.png": sample,
    "textures/item/gem.png": sample,
    "textures/block/side.png": sample,
    "textures/block/pillar_top.png": sample,
    "textures/block/end.png": sample,
    "textures/block/end.png.mcmeta": '{"animation":{}}',
    "textures/block/blink.png": pixels(1, [255, 0, 0, 255, 0, 0, 255, 255]),
    "textures/block/blink.png.mcmeta": '{"animation":{"frames":[1,0]}}',
    "models/block/blink.json": JSON.stringify({
      parent: "block/column",
      textures: { side: "block/blink", end: "block/blink" },
    }),
    "models/block/column.json": JSON.stringify({
      textures: { particle: "#side", alias: "#end" },
      elements: [
        {
          from: [0, 0, 0],
          to: [16, 16, 16],
          faces: {
            up: { texture: "#alias" },
            north: { texture: "#side", tintindex: 0 },
          },
        },
      ],
    }),
    "models/block/pillar.json": JSON.stringify({
      parent: "minecraft:block/column",
      textures: {
        end: "block/end",
        side: "minecraft:block/side",
        cap: "block/pillar_top",
      },
    }),
    "models/item/pillar.json": JSON.stringify({ parent: "block/pillar" }),
    "models/item/loop.json": JSON.stringify({ parent: "item/loop" }),
    "models/block/broken.json": JSON.stringify({
      parent: "block/pillar",
      textures: { end: "block/missing" },
    }),
    "models/block/orphan.json": JSON.stringify({ parent: "block/missing" }),
    "models/block/cage.json": JSON.stringify({
      textures: { side: "block/side" },
      elements: [
        {
          from: [0, 0, 0],
          to: [16, 16, 16],
          faces: { north: { texture: "#side" } },
        },
        {
          from: [15.998, 0.002, 0.002],
          to: [0.002, 15.998, 15.998],
          faces: { south: { texture: "#side", uv: [16, 0, 0, 16] } },
        },
      ],
    }),
    "models/item/flat.json": JSON.stringify({
      parent: "builtin/generated",
      textures: { layer0: "item/gem" },
    }),
    "models/item/alt.json": JSON.stringify({
      textures: { layer0: "item/ruby" },
      overrides: [{ predicate: { time: 1 }, model: "item/pillar" }],
    }),
    "models/item/bad.json": JSON.stringify({ textures: { a: "#b", b: "#a" } }),
    "blockstates/pillar.json": JSON.stringify({
      variants: { "axis=y": { model: "block/pillar" } },
    }),
    "blockstates/stand.json": JSON.stringify({
      variants: { "": { model: "block/pillar" } },
    }),
    ...extra,
  };
  const jar = zip({
    ...Object.fromEntries(
      Object.entries(parts).map(([k, v]) => ["assets/minecraft/" + k, v]),
    ),
    ...data,
  });
  put(join(root, "launcher_profiles.json"), '{"profiles":{}}');
  const version = join(root, "versions", base, base);
  put(version + ".jar", jar);
  put(
    version + ".json",
    JSON.stringify({
      id: base,
      assetIndex: { id: "17" },
      downloads: { client: { size: jar.length, sha1: hash(jar) } },
    }),
  );
  const zh = JSON.stringify({
      "item.minecraft.ruby": "红宝石",
      "item.minecraft.gem": "铁矿石",
      "block.minecraft.pillar": "橡木柱",
      "entity.minecraft.wolf": "狼",
      "entity.minecraft.cat": "猫",
      "entity.minecraft.ocelot": "豹猫",
      "entity.minecraft.villager": "村民",
      "entity.minecraft.villager.librarian": "图书管理员",
      "entity.minecraft.zombie": "僵尸",
      "entity.minecraft.husk": "尸壳",
      "entity.minecraft.fox": "狐狸",
      "entity.minecraft.creeper": "苦力怕",
      "entity.minecraft.ender_dragon": "末影龙",
      "entity.minecraft.wandering_trader": "流浪商人",
    }),
    h = hash(zh);
  put(
    join(root, "assets/indexes/17.json"),
    JSON.stringify({ objects: { "minecraft/lang/zh_cn.json": { hash: h } } }),
  );
  const language = join(root, "assets/objects", h.slice(0, 2), h);
  put(language, zh);
  setGameDir(cwd, { path: root });
  const ctx = {
    cwd,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath: mod } },
      ],
    },
  };
  const ext = await importTestExtension(
    kind === "find"
      ? "../.pi/extensions/find-game-asset.ts"
      : "../.pi/extensions/process-2d-asset.ts",
  );
  let tool;
  ext.default({ registerTool: (x) => (tool = x) });
  const run = (args, c = ctx) =>
    tool.execute("test", args, undefined, undefined, c);
  return {
    cwd,
    mod,
    parts,
    ctx,
    language,
    run,
    empty: { cwd, sessionManager: { getEntries: () => [] } },
    read: (f) => decodePng(fs.readFileSync(join(mod, f))).rgba,
  };
}
async function templates(t) {
  const { Structure, NbtList, NbtFile, NbtCompound, NbtString } =
    await import("../vendor/structure/lodestone.mjs");
  function part(name, ...ids) {
    const s = new Structure([1, 2, 1]);
    s.addBlock([0, 0, 0], "minecraft:" + name);
    const root = s.toNbt({ dataVersion: 3955 });
    for (const id of ids) {
      const entity = new NbtCompound();
      const nbt = new NbtCompound();
      nbt.set("id", new NbtString("minecraft:" + id));
      entity.set("nbt", nbt);
      root.getList("entities").add(entity);
    }
    return root;
  }
  const hull = part("red_wool");
  hull.set(
    "palettes",
    new NbtList([
      hull.getList("palette"),
      part("gold_block").getList("palette"),
    ]),
  );
  hull.delete("palette");
  const compress = (root) => Buffer.from(new NbtFile("", root, "gzip").write());
  const original = compress(hull);
  const start = part("jigsaw");
  const metadata = new NbtCompound();
  metadata.set("pool", new NbtString("minecraft:pillager_outpost/towers"));
  start.getList("blocks").get(0).set("nbt", metadata);
  const fixture = await setup(
    t,
    "find",
    {},
    {
      "data/minecraft/structure/shipwreck/with_mast.nbt": original,
      "data/minecraft/structure/stable/start.nbt": compress(
        part("jigsaw", "horse", "horse"),
      ),
      "data/minecraft/structure/igloo/cellar.nbt": compress(
        part("stone", "villager", "zombie_villager"),
      ),
      "data/minecraft/structure/pillager_outpost/base_plate.nbt":
        compress(start),
      "data/minecraft/structure/village/desert/houses/desert_small_house_1.nbt":
        compress(part("sandstone")),
      "data/minecraft/structure/pillager_outpost/watchtower.nbt": compress(
        part("oak_planks"),
      ),
      "data/minecraft/worldgen/template_pool/pillager_outpost/towers.json":
        JSON.stringify({
          elements: [
            {
              element: {
                elements: [
                  { location: "minecraft:pillager_outpost/watchtower" },
                ],
              },
            },
          ],
        }),
    },
  );
  return { ...fixture, original };
}

test("search_structure ranks visible parts across terms, lists pools and preserves empty starts in text", async (t) => {
  const { run, empty } = await templates(t);
  const action = "search_structure";
  const a = await run(
    { action, queries: ["哨站", "shipwreck", "沉船"], limit: 2 },
    empty,
  );
  const { items, message, image } = a.structuredContent;
  assert.equal(a.content[0].text, message);
  assert.equal(a.content[1].data, image.data);
  assert.ok(decodePng(Buffer.from(image.data, "base64")).width >= 512);
  assert.equal(items.length, 2);
  const tower = items.find((i) => i.key === "pillager_outpost/watchtower");
  assert.deepEqual(tower.pools, ["minecraft:pillager_outpost/towers"]);
  assert.equal(items.find((i) => i.key.startsWith("shipwreck/")).palettes, 2);
  const b = await run(
    { action, query: "minecraft:pillager_outpost/base_plate", preview: false },
    empty,
  );
  assert.equal(b.content.length, 1);
  assert.equal(b.details.items[0].jigsaw, true);
  assert.equal(b.details.items[0].visible, false);
  assert.deepEqual(b.details.items[0].size, [1, 2, 1]);
  const via = await run(
    { action, query: "pillager_outpost/base_plate" },
    empty,
  );
  assert.equal(via.details.items[0].via, "pillager_outpost/base_plate");
  assert.equal(via.details.items[0].key, tower.key);
  const desert = await run(
    { action, query: "沙漠村庄", preview: false },
    empty,
  );
  assert.equal(
    desert.details.items[0]?.key,
    "village/desert/houses/desert_small_house_1",
  );
  const c = await run({ action, query: "nonexistent/no/such/key" }, empty);
  assert.deepEqual(c.details.items, []);
  await assert.rejects(
    run({ action, query: "shipwreck", palette: 2 }),
    /STRUCTURE_PALETTE.*0.*1/,
  );
});

test("search_structure finds entities by ID and returns text for templates without visible blocks", async (t) => {
  const { run, empty } = await templates(t);
  const action = "search_structure";
  for (const query of ["stable/start", "horse", "minecraft:horse"]) {
    const result = await run({ action, query, limit: 1 }, empty);
    const { status, message, items, image } = result.structuredContent;
    assert.equal(status, "PASS");
    assert.equal(items.length, 1);
    assert.equal(items[0].key, "stable/start");
    assert.equal(items[0].entities, 2);
    assert.deepEqual(items[0].entityIds, ["minecraft:horse"]);
    assert.match(message, /entities=2.*minecraft:horse.*no visible blocks/);
    assert.equal(image, undefined);
  }
  const fuzzy = await run({ action, query: "horse", preview: false }, empty);
  assert.equal(fuzzy.details.items[0].key, "stable/start");
  assert.ok(fuzzy.details.items.some((i) => i.key.includes("house")));
  const text = await run(
    { action, query: "zombie_villager", preview: false },
    empty,
  );
  assert.deepEqual(text.details.items[0].entityIds, [
    "minecraft:villager",
    "minecraft:zombie_villager",
  ]);
});

test("search_structure numbers the rendered items first in mixed previews", async (t) => {
  const { run, empty } = await templates(t);
  const { items, image, message } = (
    await run(
      {
        action: "search_structure",
        queries: ["stable/start", "zombie_villager"],
        limit: 2,
      },
      empty,
    )
  ).structuredContent;
  assert.deepEqual(
    items.map((i) => [i.position, i.key]),
    [
      [1, "igloo/cellar"],
      [2, "stable/start"],
    ],
  );
  assert.match(message, /#1  igloo\/cellar.*minecraft:zombie_villager/);
  const png = decodePng(Buffer.from(image.data, "base64"));
  assert.equal(png.width, png.height);
});

test("inspect_structure reads the requested palette before returning materials", async (t) => {
  const { ctx, mod, original } = await templates(t);
  fs.writeFileSync(join(mod, "boat.nbt"), original);
  let tool;
  (await importTestExtension("../.pi/extensions/inspect-structure.ts")).default(
    { registerTool: (x) => (tool = x) },
  );
  const result = await tool.execute(
    "inspect",
    { input: "boat.nbt", palette: 1 },
    undefined,
    undefined,
    ctx,
  );
  assert.deepEqual(result.structuredContent.materials, {
    "minecraft:gold_block": 1,
  });
});

test("extract_structure preserves bytes, checks the complete selection and protects edits", async (t) => {
  const { run, cwd, original, mod, ctx } = await templates(t);
  const action = "extract_structure",
    key = "minecraft:shipwreck/with_mast";
  await assert.rejects(
    run({ action, keys: [key, "../escape"] }),
    /STRUCTURE_KEY/,
  );
  assert.ok(!fs.existsSync(join(mod, ".preview")));
  const a = await run({ action, keys: [key, "pillager_outpost/watchtower"] });
  assert.equal(a.details.items.length, 2);
  const input = a.structuredContent.items[0].path;
  assert.ok(a.structuredContent.message.includes(input));
  assert.match(a.structuredContent.message, /palettes=2.*cacheHit=false/);
  assert.equal(a.content[0].text, a.structuredContent.message);
  assert.match(
    input,
    /\.preview\/vanilla\/1\.21\.1\/data\/minecraft\/structure\/shipwreck\/with_mast\.nbt$/,
  );
  assert.equal((await run({ action, key })).details.items[0].cacheHit, true);
  const tool = async (name, p) => {
    const ext = await importTestExtension("../.pi/extensions/" + name + ".ts");
    let tool;
    ext.default({ registerTool: (x) => (tool = x) });
    return (
      await tool.execute("test", { input, ...p }, undefined, undefined, ctx)
    ).structuredContent;
  };
  assert.equal(
    (await tool("inspect-structure", {})).materials["minecraft:red_wool"],
    1,
  );
  assert.equal(
    (await tool("inspect-structure", { palette: 1 })).materials[
      "minecraft:gold_block"
    ],
    1,
  );
  await assert.rejects(
    tool("inspect-structure", { palette: 2 }),
    /STRUCTURE_PALETTE.*0.*1/,
  );
  const red = await tool("preview-structure", {});
  const gold = await tool("preview-structure", { palette: 1 });
  assert.ok(red.image && gold.image && red.image.data !== gold.image.data);
  const file = join(cwd, input);
  assert.deepEqual(fs.readFileSync(file), original);
  fs.writeFileSync(file, "edits");
  await assert.rejects(run({ action, key }), /ASSET_CONFLICT/);
  assert.equal(fs.readFileSync(file, "utf8"), "edits");
});

test("block_states no longer belongs to the visual asset search", async () => {
  const ext = await importTestExtension("../.pi/extensions/find-game-asset.ts");
  let tool;
  ext.default({ registerTool: (x) => (tool = x) });
  assert(
    !tool.parameters.action.members.some((m) => m.value === "block_states"),
  );
});

// Replace only the Java invocation. Keep launcher discovery, indexing and previews real.
async function blockFixture(t) {
  const fixture = await setup(t);
  const ext = await importTestExtension(
    "../.pi/extensions/inspect-game-data.ts",
  );
  let tool;
  ext.default({ registerTool: (x) => (tool = x) });
  assert.equal(tool.name, "inspect_game_data");
  const runData = (args, c = fixture.ctx) =>
    tool.execute("test", args, undefined, undefined, c);
  const home = process.platform === "win32" ? "USERPROFILE" : "HOME";
  const previous = process.env[home];
  process.env[home] = fixture.cwd;
  t.after(() => {
    if (previous === undefined) delete process.env[home];
    else process.env[home] = previous;
  });
  const root = join(fixture.cwd, "launcher");
  const report = join(root, "report.json");
  const calls = join(root, "calls");
  const source = {
    "minecraft:chest": {
      properties: {
        type: ["single", "left", "right"],
        waterlogged: ["true", "false"],
      },
      states: [
        { properties: { type: "left", waterlogged: "true" } },
        { default: true, properties: { type: "single", waterlogged: "false" } },
      ],
    },
    "minecraft:pillar": { states: [{ default: true }] },
  };
  put(report, JSON.stringify(source));
  return { ...fixture, root, report, source, calls, runData };
}

test("block_states uses vanilla defaults, distinguishes empty from unknown and preserves previews", async (t) => {
  const { runData, empty } = await blockFixture(t);
  const p = {
    action: "block_states",
    query: "minecraft:chest",
    queries: ["block/chest", "pillar", "item_frame"],
  };
  const result = await runData(p, empty);
  const { items, message, status } = result.structuredContent;
  assert.equal(result.content[0].text, message);
  assert.equal(result.content.length, 1);
  assert.equal(items.length, 3);
  assert.deepEqual(items[0].client.type, ["single", "left", "right"]);
  assert.deepEqual(items[0].defaults, { type: "single", waterlogged: "false" });
  assert.deepEqual(items[1].client, {});
  assert.deepEqual(items[1].defaults, {});
  assert.equal(items[2].client, null);
  assert.equal(status, "WARN");
  assert.match(message, /Defaults: .*type=single/);
  assert.match(message, /pillar .*Properties: none/);
  assert.match(message, /item_frame .*unknown block ID/);
  assert.doesNotMatch(message, /Lodestone/);
  const preview = await runData({
    action: p.action,
    queries: p.queries,
    preview: true,
  });
  assert.deepEqual(
    preview.structuredContent.items.map((row) => row.id),
    items.map((row) => row.id),
  );
  assert.equal(preview.content[1].mimeType, "image/png");
  assert.deepEqual(preview.content[1], preview.structuredContent.image);
  assert(
    decodePng(Buffer.from(preview.content[1].data, "base64")).width >= 256,
  );
});
test("block_states builds once on demand, repairs a broken cache and tracks the client JAR", async (t) => {
  const { run, runData, root, cwd, report, calls } = await blockFixture(t);
  const ask = () => runData({ action: "block_states", query: "chest" });
  await run({ action: "search", query: "pillar" });
  await assert.rejects(runData({ action: "block_states" }), /REQUIRED/);
  assert(!fs.existsSync(calls));
  for (const r of await Promise.all([ask(), ask()]))
    assert.equal(r.structuredContent.status, "PASS");
  assert.equal(fs.readFileSync(calls, "utf8"), "1");
  const dir = join(
    cwd,
    ".gamer-agent-pi/decompiled/minecraft-mod-repo/block-states",
  );
  const index = join(dir, fs.readdirSync(dir)[0]);
  assert.doesNotMatch(fs.readFileSync(index, "utf8"), /"states"/);
  fs.unlinkSync(report);
  assert.equal((await ask()).structuredContent.status, "PASS");
  assert.equal(fs.readFileSync(calls, "utf8"), "1");
  put(index, "{");
  put(
    report,
    JSON.stringify({ "minecraft:chest": { states: [{ default: true }] } }),
  );
  assert.deepEqual((await ask()).structuredContent.items[0].client, {});
  assert.equal(fs.readFileSync(calls, "utf8"), "11");
  const version = join(root, "versions/1.21.1/1.21.1");
  const jar = zip({ "assets/minecraft/lang/en_us.json": "{}" });
  put(version + ".jar", jar);
  const manifest = JSON.parse(fs.readFileSync(version + ".json", "utf8"));
  manifest.downloads.client = { size: jar.length, sha1: hash(jar) };
  put(version + ".json", JSON.stringify(manifest));
  assert.equal((await ask()).structuredContent.status, "PASS");
  assert.equal(fs.readFileSync(calls, "utf8"), "111");
});
test("block_states reports unbound clients and failed generation without using renderer values", async (t) => {
  const { runData, mod, report, source } = await blockFixture(t);
  const p = { action: "block_states", query: "chest" };
  const result = await runData(p, { cwd: mod });
  assert.match(result.content[0].text, /^FAIL[\s\S]*NEXT:/);
  assert.equal(result.structuredContent.status, "FAIL");
  assert.equal(result.structuredContent.message, result.content[0].text);
  fs.unlinkSync(report);
  const failed = await runData(p);
  assert.match(failed.content[0].text, /^FAIL[\s\S]*NEXT:/);
  assert.equal(failed.structuredContent.status, "FAIL");
  assert.equal(failed.structuredContent.message, failed.content[0].text);
  assert.doesNotMatch(failed.content[0].text, /Lodestone/);
  put(report, JSON.stringify(source));
  assert.equal((await runData(p)).structuredContent.status, "PASS");
});
test("search supports both languages, typo, resource keys and missing optional locale", async (t) => {
  const { run, language, empty } = await setup(t);
  for (const query of [
    "红宝石",
    "red ruby",
    "red rubi",
    "minecraft:item/ruby",
    "item/ruby",
  ]) {
    const r = await run({ action: "search", query }, empty);
    assert.equal(r.details.items[0].key, "item/ruby", query);
  }
  const results = (
    await run({ action: "search", query: "橡木柱", type: "block" })
  ).details.items;
  assert.equal(results.length, 3);
  assert.equal(results[0].key, "block/pillar_top");
  assert(results[0].models.includes("block/pillar"));
  assert.deepEqual(
    (await run({ action: "search", query: "zzzzzzzzz" })).details.items,
    [],
  );
  assert.deepEqual(
    (await run({ action: "search", query: "红宝石" })).details.items.map(
      (x) => x.key,
    ),
    ["item/ruby"],
  );
  assert.deepEqual(
    (await run({ action: "search", query: "item/ruby" })).details.items.map(
      (x) => x.key,
    ),
    ["item/ruby"],
  );
  assert.deepEqual(
    (await run({ action: "search", query: "red unrelated" })).details.items,
    [],
  );
  fs.unlinkSync(language);
  assert.equal(
    (await run({ action: "search", query: "Red Ruby" })).details.chinese,
    false,
  );
});
async function entityTextures(t) {
  const textures = [
    "wolf/wolf",
    "wolf/wolf_tame",
    "wolf/wolf_angry",
    "wolf/wolf_collar",
    "wolf/wolf_armor",
    "wolf/dappled",
    "cat/ocelot",
    "cat/tabby",
    "cat/cat_collar",
    "villager/villager",
    "villager/profession/librarian",
    "zombie/husk",
    "zombie/zombie",
    "fox/fox",
    "fox/snow_fox",
    "banner/creeper",
    "shield/creeper",
    "creeper/creeper",
    "creeper/creeper_armor",
    "enderdragon/dragon",
    "enderdragon/dragon_eyes",
    "wandering_trader",
    "wolf/unrelated",
    "cat/unrelated",
    "spider_eyes",
  ];
  return setup(
    t,
    "find",
    {
      "lang/en_us.json": JSON.stringify({
        "entity.minecraft.wolf": "Wolf",
        "entity.minecraft.cat": "Cat",
        "entity.minecraft.ocelot": "Ocelot",
        "entity.minecraft.villager": "Villager",
        "entity.minecraft.villager.librarian": "Librarian",
        "entity.minecraft.zombie": "Zombie",
        "entity.minecraft.husk": "Husk",
        "entity.minecraft.fox": "Fox",
        "entity.minecraft.creeper": "Creeper",
        "entity.minecraft.ender_dragon": "Ender Dragon",
        "entity.minecraft.wandering_trader": "Wandering Trader",
        "entity.minecraft.spider": "Spider",
      }),
      ...Object.fromEntries(
        textures.map((k) => ["textures/entity/" + k + ".png", sample]),
      ),
    },
    {
      "data/minecraft/wolf_variant/pale.json": JSON.stringify({
        wild_texture: "minecraft:entity/wolf/wolf",
        tame_texture: "minecraft:entity/wolf/wolf_tame",
        angry_texture: "minecraft:entity/wolf/wolf_angry",
      }),
      "data/minecraft/wolf_variant/spotted.json":
        '{"wild_texture":"minecraft:entity/wolf/dappled"}',
    },
  );
}

test("entity search identifies vanilla layers and separates armor from skin", async (t) => {
  const { run, empty } = await entityTextures(t);
  const result = await run(
    { action: "search", query: "狼", preview: false },
    empty,
  );
  assert.equal(result.details.items[0].layer, "minecraft:wolf#main");
  assert.match(result.content[0].text, /minecraft:wolf#main/);
  for (const [key, layer] of [
    ["wolf/wolf_armor", "wolf_armor#main"],
    ["wolf/wolf_tame", "wolf#main"],
    ["cat/cat_collar", "cat#collar"],
  ]) {
    const info = await run({ action: "info", key: "entity/" + key }, empty);
    assert.equal(info.details.items[0].layer, "minecraft:" + layer);
  }
});

test("entity_model gives the reader oriented edges and inclusive paint pixels for turned and mirrored faces", async (t) => {
  const { run, empty } = await setup(t, "find", {
    "textures/entity/panels.png": encodePng({
      width: 64,
      height: 32,
      rgba: Buffer.alloc(64 * 32 * 4, 255),
    }),
  });
  const result = await run(
    {
      action: "entity_model",
      key: "panels",
      texture: "entity/panels",
      preview: false,
    },
    empty,
  );
  const text = result.content[0].text;
  assert.match(
    text,
    /#1 front \[30,20,36,29\] top\/bottom U=36\/30 left\/right V=20\/29 \| pixels right V20\.\.28 down U35\.\.30/,
  );
  assert.match(
    text,
    /#2 front \[36,20,42,29\] top\/bottom U=36\/42 left\/right V=20\/29 \| pixels right V20\.\.28 down U36\.\.41/,
  );
  assert.deepEqual(
    result.structuredContent.parts[0].faces[0].uv,
    [36, 20, 36, 29, 30, 29, 30, 20],
  );
  assert.equal(result.content.length, 1);
  assert.equal(result.structuredContent.uvMap, undefined);
  assert.equal(result.structuredContent.uvModel, undefined);
});

test("entity_model keeps collapsed and partially off-texture faces without inventing paintable pixels", async (t) => {
  const { run, empty } = await entityTextures(t);
  const request = {
    action: "entity_model",
    key: "thin",
    texture: "entity/wolf/wolf",
  };
  const result = await run(request, empty);
  assert.equal(result.details.status, "PASS");
  assert.match(result.content[0].text, /\[0,0,0,1\].*no area/i);
  assert.match(result.content[0].text, /\[-1,0,2,1\].*right U0\.\.1/);
  assert.ok(result.structuredContent.uvMap);
});

test("entity_model returns matching numbered texture and model guides, keeping the vanilla preview first", async (t) => {
  const { run, empty } = await setup(t, "find", {
    "textures/entity/panels.png": encodePng({
      width: 64,
      height: 32,
      rgba: Buffer.alloc(64 * 32 * 4, 255),
    }),
  });
  const result = await run(
    { action: "entity_model", key: "panels", texture: "entity/panels" },
    empty,
  );
  const { image, uvMap, uvModel, parts } = result.structuredContent;
  assert.equal(result.content.length, 4);
  assert.deepEqual(result.content.slice(1), [image, uvMap, uvModel]);
  assert.deepEqual(
    parts.map((p) => p.faces[0].region),
    [1, 2],
  );
  const [base, atlas, guide] = [image, uvMap, uvModel].map((p) =>
    decodePng(Buffer.from(p.data, "base64")),
  );
  assert.deepEqual(
    [base.width, base.height, guide.width, guide.height],
    [1024, 1024, 1024, 1024],
  );
  const scale = atlas.width / 64;
  assert.ok(
    Number.isInteger(scale) && atlas.height === 32 * scale && scale >= 8,
  );
  const pixel = (im, x, y) => im.rgba.readUInt32BE(4 * (y * im.width + x));
  const first = pixel(atlas, 31 * scale + 4, 22 * scale + 4);
  const second = pixel(atlas, 39 * scale + 4, 22 * scale + 4);
  assert.notEqual(first, second);
  assert.notEqual(first, pixel(atlas, 1, 1));
  assert.equal(pixel(guide, 660, 216), first);
  assert.equal(pixel(guide, 876, 216), second);
  assert.notEqual(pixel(base, 660, 216), first);
});

test("entity_model counts clear and partial pixels per region even in text mode", async (t) => {
  const rgba = Buffer.alloc(64 * 32 * 4, 255);
  for (let y = 20; y < 29; y++) {
    for (let x = 30; x < 36; x++) rgba[4 * (64 * y + x) + 3] = 0;
  }
  rgba[4 * (64 * 20 + 36) + 3] = 1;
  rgba[4 * (64 * 28 + 41) + 3] = 254;
  const { run, empty } = await setup(t, "find", {
    "textures/entity/panels.png": encodePng({ width: 64, height: 32, rgba }),
  });
  const result = await run(
    {
      action: "entity_model",
      key: "panels",
      texture: "entity/panels",
      preview: false,
    },
    empty,
  );
  assert.equal(result.content.length, 1);
  assert.match(result.content[0].text, /#1 front .*transparent 54\/54/);
  assert.match(
    result.content[0].text,
    /#2 front .*transparent 0\/54.*partial 2\/54/,
  );
  assert.deepEqual(
    result.structuredContent.parts.map((p) => p.faces[0].alpha),
    [
      { transparent: 54, partial: 0, total: 54 },
      { transparent: 0, partial: 2, total: 54 },
    ],
  );
});

test("entity_model reveals an inner region through an opening and can show solid geometry", async (t) => {
  // Left half of the atlas is the outer coat. Its center is open.
  const rgba = Buffer.alloc(8 * 4 * 4, 255);
  for (let y = 0; y < 4; y++) {
    for (const x of [1, 2]) rgba[4 * (y * 8 + x) + 3] = 0;
  }
  const { run, empty } = await setup(t, "find", {
    "textures/entity/coat.png": encodePng({ width: 8, height: 4, rgba }),
  });
  const req = { action: "entity_model", key: "coat", texture: "entity/coat" };
  const normal = (await run(req, empty)).structuredContent;
  const solid = (await run({ ...req, uvGuide: "geometry" }, empty))
    .structuredContent;
  const again = (await run({ ...req, uvGuide: "texture" }, empty))
    .structuredContent;
  const decode = (p) => decodePng(Buffer.from(p.data, "base64"));
  const pixel = (im, x, y) => im.rgba.readUInt32BE(4 * (y * im.width + x));
  const atlas = decode(normal.uvMap);
  const outer = pixel(atlas, 60, 60),
    inner = pixel(atlas, 860, 60);
  assert.notEqual(outer, inner);
  const front = decode(normal.uvModel);
  assert.equal(pixel(front, 608, 200), outer);
  assert.equal(pixel(front, 768, 200), inner);
  assert.equal(pixel(decode(solid.uvModel), 768, 200), outer);
  assert.equal(again.uvModel.data, normal.uvModel.data);
  assert.equal(solid.image.data, normal.image.data);
  assert.equal(solid.uvMap.data, normal.uvMap.data);
  assert.match(normal.message, /#1 front .*transparent 8\/16/);
  assert.match(normal.message, /#2 front .*transparent 0\/16/);
});

test("entity_model includes named pivots even when no default skin is available", async (t) => {
  const { run, empty } = await entityTextures(t);
  for (const key of ["wolf", "panels"]) {
    const r = await run({ action: "entity_model", key, preview: false }, empty);
    const { bones, status, message, image } = r.structuredContent;
    assert.equal(status, key === "wolf" ? "PASS" : "PARTIAL");
    assert.equal(image, undefined);
    assert.deepEqual(bones?.[1], {
      name: "mount",
      path: "/mount",
      parent: "/",
      pivot: [1, 2, 3],
      rotation: [10, 20, 30],
      cubes: 0,
    });
    assert.match(message, /\/mount.*1,2,3.*10,20,30/);
    if (key === "panels") assert.match(message, /NEXT:/);
  }
});

test("entity_model shows pixel UVs, shared parts and a four-view preview without a bound project", async (t) => {
  const { run, empty } = await entityTextures(t);
  const request = { action: "entity_model", key: "minecraft:wolf" };
  const out = await run(request, empty);
  const { layer, parts, texture, image } = out.structuredContent;
  assert.equal(layer, "minecraft:wolf#main");
  assert.equal(texture, "entity/wolf/wolf");
  assert.equal(parts.length, 2);
  assert.deepEqual(parts[0].sharedWith, ["/head#1"]);
  assert.equal(parts[0].faces[0].region, 1);
  assert.equal(parts[1].faces[0].region, 1);
  assert.match(out.content[0].text, /pixels right U0\.\.2 down V0\.\.0/);
  assert.equal(Math.max(...parts[0].faces[0].uv), 3);
  assert.match(out.content[0].text, /head.*shared/i);
  assert.match(out.content[0].text, /UV/);
  assert.deepEqual(out.content[1], image);
  assert.equal(decodePng(Buffer.from(image.data, "base64")).width, 1024);
  const tame = await run(
    {
      ...request,
      key: layer,
      texture: "entity/wolf/wolf_tame",
      preview: false,
    },
    empty,
  );
  assert.equal(tame.details.texture, "entity/wolf/wolf_tame");
  assert.equal(tame.content.length, 1);
  await assert.rejects(
    run({ ...request, texture: "entity/missing", preview: false }, empty),
    /MISSING_TEXTURE/,
  );
  const bad = await run({ ...request, key: "minecraft:unknown" }, empty);
  assert.match(bad.content[0].text, /NEXT:/);
  assert.equal(bad.structuredContent.image, undefined);
});

test("preview_model places a textured draft on a vanilla bone and preserves the model and image contract", async (t) => {
  const { ctx, mod } = await entityTextures(t);
  const ext = await importTestExtension("../.pi/extensions/preview-model.ts");
  let tool;
  ext.default({ registerTool: (t) => (tool = t) });
  const input = "art/charm.bbmodel";
  const draft = fs.readFileSync(
    new URL("../reference/pond_duck/art/duck.bbmodel", import.meta.url),
  );
  put(join(mod, input), draft);
  const run = (p) =>
    tool.execute("test", { input, ...p }, undefined, undefined, ctx);
  const opts = {
    entity: "wolf",
    attachTo: "/mount",
    offset: [3, 1, 0],
    scale: 0.2,
    view: "front",
  };
  const combined = await run({ ...opts, out: ".preview/combined.png" });
  for (const key of ["attachTo", "offset", "rotation", "scale", "texture"])
    assert.equal(tool.parameters[key]?.kind, "Optional");
  const { message, image } = combined.structuredContent;
  assert.match(
    message,
    /Attachment: minecraft:wolf#main.*bone=\/mount.*vanilla default pose/,
  );
  assert.match(message, /Chat: .*charm\.bbmodel/);
  assert.equal(combined.content[1].data, image.data);
  assert.equal(
    fs.readFileSync(join(mod, ".preview/combined.png")).toString("base64"),
    image.data,
  );
  const { width, rgba } = decodePng(Buffer.from(image.data, "base64"));
  assert.equal(width, 768);
  const red = (buf) =>
    buf.some(
      (r, i) => i % 4 === 0 && r > 190 && buf[i + 1] < 10 && buf[i + 2] < 10,
    );
  assert.ok(red(rgba), "vanilla red texture missing");
  const plain = await run({ view: "front" });
  assert.notEqual(plain.structuredContent.image.data, image.data);
  const zoom = await run({
    ...opts,
    focus: "attachment",
    rotation: [0, 90, 0],
  });
  assert.notEqual(zoom.structuredContent.image.data, image.data);
  const pair = await run({
    ...opts,
    animation: "walk",
    frames: 2,
    compare: input,
  });
  const strip = decodePng(
    Buffer.from(pair.structuredContent.image.data, "base64"),
  );
  assert.equal(strip.width, 768);
  assert.equal(strip.height, 768);
  const noSkin = await run({ ...opts, entity: "panels" });
  assert.match(
    noSkin.structuredContent.message,
    /PARTIAL.*No default texture[\s\S]*NEXT:/,
  );
  assert.ok(
    (await run({ ...opts, entity: "panels", texture: "entity/wolf/wolf" }))
      .structuredContent.image,
  );
  await assert.rejects(
    run({ ...opts, input: "../other/a.bbmodel" }),
    /MODEL_PATH/,
  );
  await assert.rejects(run({ ...opts, input: "a.png" }), /MODEL_INPUT/);
  await assert.rejects(run({ attachTo: "/mount" }), /MODEL_INPUT/);
  await assert.rejects(
    run({ ...opts, attachTo: "/missing" }),
    /MODEL_.*\/mount/,
  );
  for (const bad of [
    { rotation: [1, 2] },
    { offset: [0, 0, NaN] },
    { scale: 0 },
  ])
    await assert.rejects(run({ ...opts, ...bad }), /MODEL_/);
  assert.deepEqual(fs.readFileSync(join(mod, input)), draft);
});

test("preview_model and entity cards reuse a PNG without allowing writes outside the project", async (t) => {
  const { ctx, cwd, mod } = await entityTextures(t);
  const use = async (name) => {
    const ext = await importTestExtension("../.pi/extensions/" + name + ".ts");
    let tool;
    ext.default({ registerTool: (x) => (tool = x) });
    return (args) => tool.execute("test", args, undefined, undefined, ctx);
  };
  const preview = await use("preview-model"),
    card = await use("render-art-card");
  const params = { input: "a.png", entity: "wolf" };
  const skin = fs.readFileSync(join(mod, "a.png"));
  const zoom = await preview({
    ...params,
    view: "front",
    focus: "HEAD",
    out: ".preview/wolf.png",
  });
  assert.equal(zoom.structuredContent.out, "your_mods/demo/.preview/wolf.png");
  assert.equal(
    fs.readFileSync(join(mod, ".preview/wolf.png")).toString("base64"),
    zoom.structuredContent.image.data,
  );
  await assert.rejects(
    preview({ ...params, out: "your_mods/demo/./a.png" }),
    /ART_PATH/,
  );
  assert.deepEqual(fs.readFileSync(join(mod, "a.png")), skin);
  const missing = await preview({
    ...params,
    entity: "unknown",
    out: "absent.png",
  });
  assert.equal(missing.structuredContent.out, undefined);
  assert.equal(fs.existsSync(join(mod, "absent.png")), false);
  assert.equal(zoom.content[1].data, zoom.structuredContent.image.data);
  assert.equal(
    decodePng(Buffer.from(zoom.structuredContent.image.data, "base64")).width,
    768,
  );
  assert.doesNotMatch(zoom.content[0].text, /Final Mod Page/);
  const all = await preview({ ...params, input: "your_mods/demo/a.png" });
  assert.equal(
    decodePng(Buffer.from(all.content[1].data, "base64")).width,
    1024,
  );
  await assert.rejects(preview({ ...params, focus: "fin" }), /MODEL_FOCUS/);
  await assert.rejects(
    preview({ ...params, input: "../private.png" }),
    /ART_PATH/,
  );
  const cp = { ...params, id: "mob", kind: "entity", name: "Test" };
  const result = await card(cp);
  const html = () => fs.readFileSync(join(cwd, result.details.path), "utf8");
  assert.match(html(), /<img data-model/);
  assert.ok(html().includes(all.content[1].data));
  put(join(mod, "a.png"), pixels(1, [55, 66, 77, 255]));
  await card(cp);
  assert.match(html(), /data-previous/);
  const fallback = await card({ ...cp, entity: "unknown" });
  assert.match(fallback.content[0].text, /PARTIAL[\s\S]*NEXT:/);
  assert.doesNotMatch(html(), /<img data-model/);
  assert.match(html(), /data-current/);
});

test("entity search ranks bodies before layers and unrelated assets in both languages", async (t) => {
  const { run, empty, language } = await entityTextures(t);
  const search = { action: "search", type: "entity", preview: false };
  for (const [zh, id, key] of [
    ["狼", "wolf", "wolf/wolf"],
    ["猫", "cat", "cat/tabby"],
    ["村民", "villager", "villager/villager"],
    ["僵尸", "zombie", "zombie/zombie"],
    ["狐狸", "fox", "fox/fox"],
    ["苦力怕", "creeper", "creeper/creeper"],
    ["末影龙", "ender_dragon", "enderdragon/dragon"],
    ["流浪商人", "wandering_trader", "wandering_trader"],
  ]) {
    for (const query of [zh, id.replaceAll("_", " "), "minecraft:" + id]) {
      const { items } = (await run({ ...search, query }, empty))
        .structuredContent;
      assert.equal(items[0]?.key, "entity/" + key, query);
      assert.equal(items[0].entity, "minecraft:" + id);
      assert.deepEqual(items[0].models, []);
      assert.ok(items[0].names.includes(zh));
    }
  }
  fs.unlinkSync(language);
  const result = (await run({ ...search, query: "ender dragon" }, empty))
    .structuredContent;
  assert.equal(result.chinese, false);
  assert.equal(result.items[0].key, "entity/enderdragon/dragon");
  assert.deepEqual(result.items[0].names, ["Ender Dragon"]);
});

test("entity search reads variant data, respects exact paths and keeps shared directories separate", async (t) => {
  const { run, empty } = await entityTextures(t);
  const search = { action: "search", type: "entity", preview: false };
  const wolves = (await run({ ...search, query: "狼" }, empty))
    .structuredContent;
  assert.deepEqual(
    Object.fromEntries(
      wolves.items.map((i) => [i.key.split("/").pop(), i.role]),
    ),
    {
      wolf: "wild",
      wolf_tame: "tame",
      wolf_angry: "angry",
      wolf_armor: "armor",
      wolf_collar: "collar",
      dappled: "wild",
    },
  );
  assert.match(wolves.message, /minecraft:wolf.*wild/);
  const exact = (
    await run(
      {
        ...search,
        query: "assets/minecraft/textures/entity/banner/creeper.png",
      },
      empty,
    )
  ).structuredContent;
  assert.equal(exact.items[0].key, "entity/banner/creeper");
  assert.equal(exact.items[0].entity, undefined);
  assert.equal(
    (await run({ action: "info", key: "entity/cat/unrelated" }, empty)).details
      .items[0].entity,
    undefined,
  );
  for (const [key, entity, role] of [
    ["zombie/husk", "husk", "base"],
    ["cat/ocelot", "ocelot", "base"],
    ["cat/cat_collar", "cat", "collar"],
    ["enderdragon/dragon_eyes", "ender_dragon", "eyes"],
    ["fox/snow_fox", "fox", "variant"],
    ["spider_eyes", "spider", "eyes"],
  ]) {
    const item = (await run({ action: "info", key: "entity/" + key }, empty))
      .structuredContent.items[0];
    assert.equal(item.entity, "minecraft:" + entity);
    assert.equal(item.role, role);
    assert.deepEqual(item.models, []);
  }
  const sheet = (
    await run(
      {
        ...search,
        preview: true,
        queries: ["苦力怕", "猫", "图书管理员", "尸壳"],
        limit: 4,
      },
      empty,
    )
  ).structuredContent;
  assert.deepEqual(
    new Set(sheet.items.map((i) => i.key)),
    new Set([
      "entity/creeper/creeper",
      "entity/cat/tabby",
      "entity/villager/profession/librarian",
      "entity/zombie/husk",
    ]),
  );
  assert.equal(sheet.image.mimeType, "image/png");
});

test("texture search covers each term before filling by score, with a single numbered image", async (t) => {
  const { run, empty, mod } = await setup(t);
  const r = await run(
    {
      action: "search",
      queries: ["橡木柱", "item/ruby", "红宝石", "item/ruby"],
      limit: 3,
    },
    empty,
  );
  const { image, items, message } = r.structuredContent;
  assert.deepEqual(
    new Set(items.slice(0, 2).map((x) => x.key)),
    new Set(["block/pillar_top", "item/ruby"]),
  );
  assert.equal(items.length, 3);
  assert.equal(new Set(items.map((x) => x.key)).size, 3);
  assert.equal(items.find((i) => i.key === "item/ruby").score, 100);
  assert.deepEqual(
    items.map((x) => x.position),
    [1, 2, 3],
  );
  assert.equal(r.content.length, 2);
  assert.deepEqual(r.content[1], image);
  assert.equal(r.content[0].text, message);
  assert(!message.includes('"models"'));
  assert.match(message, /红宝石/);
  assert.match(message, /3x1/);
  for (const item of items)
    assert(
      message
        .split("\n")
        .some(
          (l) =>
            l.trim().startsWith(String(item.position)) &&
            l.includes(item.key) &&
            l.includes(String(item.score)),
        ),
    );
  const png = decodePng(Buffer.from(image.data, "base64"));
  assert.deepEqual([png.width, png.height], [3 * 288, 288]);
  assert(!fs.existsSync(join(mod, ".preview")));
});
test("texture candidates occupy 256 pixels excluding their number and margins", async (t) => {
  const { run, empty } = await setup(t, "find", {
    "textures/item/red.png": pixels(
      16,
      Array(256).fill([255, 0, 0, 255]).flat(),
    ),
  });
  for (const params of [
    { action: "search", query: "item/red", limit: 1 },
    { action: "preview", keys: ["item/red"] },
  ]) {
    const result = await run(params, empty);
    const { rgba, width, height } = decodePng(
      Buffer.from(result.structuredContent.image.data, "base64"),
    );
    let red = 0;
    for (let i = 0; i < width * height; i++)
      if (rgba.readUInt32BE(i * 4) === 0xff0000ff) red++;
    assert.equal(red, 256 * 256);
  }
});
test("a texture sheet scales each source pixel by the same whole factor", async (t) => {
  const { run, empty } = await setup(t, "find", {
    "textures/item/large.png": pixels(
      48,
      Array(48 * 24)
        .fill([255, 0, 0, 255])
        .flat(),
    ),
  });
  const result = await run({ action: "preview", keys: ["item/large"] }, empty);
  const { rgba } = decodePng(
    Buffer.from(result.structuredContent.image.data, "base64"),
  );
  let red = 0;
  for (let i = 0; i < rgba.length; i += 4)
    if (rgba.readUInt32BE(i) === 0xff0000ff) red++;
  assert.equal(red, 288 * 144);
});
test("a numbered item series gets one preview unless individual frames are specified", async (t) => {
  const extra = {};
  for (let i = 0; i < 5; i++)
    extra["textures/item/ruby_0" + i + ".png"] = sample;
  extra["models/item/ruby.json"] = JSON.stringify({
    textures: Object.fromEntries(
      Array.from({ length: 5 }, (_, i) => ["frame" + i, "item/ruby_0" + i]),
    ),
  });
  const { run, empty } = await setup(t, "find", extra);
  const keys = async (args) =>
    (
      await run({ action: "search", type: "item", ...args }, empty)
    ).details.items.map((x) => x.key);
  const byName = await keys({ queries: ["红宝石", "铁矿石"] });
  assert.equal(byName.filter((k) => k.startsWith("item/ruby_")).length, 1);
  assert.deepEqual(await keys({ queries: ["item/ruby_02", "item/ruby_03"] }), [
    "item/ruby_02",
    "item/ruby_03",
  ]);
  assert.equal((await keys({ query: "红宝石", preview: false })).length, 6);
});
test("numbered frames do not hide other matches below the old text cutoff", async (t) => {
  const frames = Array.from(
    { length: 24 },
    (_, i) => "item/ruby_" + String(i).padStart(2, "0"),
  );
  const { run, empty } = await setup(t, "find", {
    ...Object.fromEntries(
      frames.map((k) => ["textures/" + k + ".png", sample]),
    ),
    "models/item/ruby.json": JSON.stringify({ textures: { ...frames } }),
    "textures/item/ruby_sword.png": sample,
  });
  const r = await run(
    { action: "search", query: "item/ruby", type: "item" },
    empty,
  );
  assert.deepEqual(
    r.details.items.map((x) => x.key),
    ["item/ruby", "item/ruby_00", "item/ruby_sword"],
  );
});
test("model search skips unusable models and duplicates, with text-only access to flat models", async (t) => {
  const { run, empty, mod } = await setup(t);
  const action = "search_model";
  const r = await run(
    {
      action,
      queries: [
        "item/flat",
        "block/broken",
        "block/pillar",
        "block/cage",
        "item/pillar",
        "block/column",
        "item/loop",
      ],
    },
    empty,
  );
  assert.deepEqual(
    r.details.items.map((x) => x.key),
    ["block/pillar", "block/cage"],
  );
  assert.deepEqual(
    r.details.items.map((x) => x.elements),
    [1, 2],
  );
  assert.equal(r.content[0].text, r.structuredContent.message);
  assert.deepEqual(r.content[1], r.structuredContent.image);
  const png = decodePng(Buffer.from(r.content[1].data, "base64"));
  assert.deepEqual([png.width, png.height], [2 * 544, 544]);
  assert(
    png.rgba.some(
      (v, i) =>
        i % 4 === 0 && v > 160 && png.rgba[i + 1] < 10 && png.rgba[i + 2] < 10,
    ),
  );
  const flat = await run({ action, query: "item/flat" }, empty);
  assert.equal(flat.content.length, 1);
  assert(!flat.structuredContent.image);
  assert.match(flat.details.message, /static|preview/i);
  const text = await run({ action, query: "item/flat", preview: false }, empty);
  assert.equal(text.details.items[0].key, "item/flat");
  assert(!text.structuredContent.image);
  assert(!fs.existsSync(join(mod, ".preview")));
});
test("asset search defaults, single query, type filter, text limit and empty selection", async (t) => {
  const extra = {};
  for (let i = 0; i < 23; i++) {
    const id = "tile_" + String(i).padStart(2, "0");
    extra["textures/block/" + id + ".png"] = sample;
    extra["models/block/" + id + ".json"] = JSON.stringify({
      parent: "block/pillar",
      textures: { side: "block/" + id },
    });
  }
  const { run, empty } = await setup(t, "find", extra);
  for (const action of ["search", "search_model"]) {
    const search = (args) => run({ action, ...args }, empty);
    const first = await search({ query: "tile", type: "block" });
    assert.equal(first.details.items.length, action === "search" ? 12 : 6);
    assert(first.structuredContent.image);
    assert.equal(
      (await search({ queries: ["tile"], limit: 12 })).details.items.length,
      12,
    );
    const plain = await search({ queries: ["tile"], preview: false });
    assert.equal(plain.details.items.length, 20);
    assert.equal(plain.content.length, 1);
    const six = await search({ query: "tile", limit: 6 });
    const sheet = decodePng(
      Buffer.from(six.structuredContent.image.data, "base64"),
    );
    assert.equal(sheet.width / sheet.height, 3 / 2);
    assert.equal(
      (await search({ query: "tile", queries: ["tile_22"], limit: 2 })).details
        .items[0].key,
      "block/tile_22",
    );
    assert.equal(
      (await search({ query: "tile", type: "item" })).details.items.length,
      0,
    );
    const none = await search({ queries: ["not_a_known_asset"] });
    assert.equal(none.content.length, 1);
    assert.match(none.details.message, /0 |no match/i);
    for (const limit of [0, 1.5, 13])
      await assert.rejects(search({ query: "tile", limit }), /LIMIT/);
    await assert.rejects(search({ queries: [" "] }), /SEARCH_REQUIRED/);
  }
});
test("search_model finds localized names, resource keys and inherited geometry without a bound mod", async (t) => {
  const { run, empty, language } = await setup(t);
  for (const query of [
    "橡木柱",
    "Oak Pillar",
    "minecraft:block/pillar",
    "models/block/pillar.json",
  ]) {
    const r = await run(
      { action: "search_model", query, type: "block" },
      empty,
    );
    assert.equal(r.details.items[0].key, "block/pillar");
    assert.equal(r.details.items[0].elements, 1);
  }
  fs.unlinkSync(language);
  const search = async (query) =>
    (await run({ action: "search_model", query }, empty)).details;
  assert.equal((await search("Oak Pillar")).chinese, false);
  assert.deepEqual((await search("no_such_model_exists")).items, []);
  assert.equal(
    (
      await run(
        { action: "search_model", query: "item/flat", preview: false },
        empty,
      )
    ).details.items[0].elements,
    0,
  );
});
test("preview_model reads vanilla geometry in memory, returns four views and explains unavailable models", async (t) => {
  const { run, empty, mod } = await setup(t);
  const preview = (key) => run({ action: "preview_model", key }, empty);
  for (const key of ["minecraft:block/pillar", "item/pillar", "block/stand"]) {
    const r = await preview(key);
    assert.equal(r.details.status, "PASS");
    assert.equal(r.details.elements, 1);
    assert.equal(r.details.view, "four");
    const image = r.structuredContent.image;
    assert.deepEqual(image, r.content[1]);
    const p = decodePng(Buffer.from(image.data, "base64"));
    assert.deepEqual([p.width, p.height], [1024, 1024]);
    // The opaque first texel is red. The green texel is translucent.
    assert(
      p.rgba.some(
        (v, i) =>
          i % 4 === 0 && v > 160 && p.rgba[i + 1] < 10 && p.rgba[i + 2] < 10,
      ),
    );
  }
  for (const key of [
    "item/flat",
    "block/unknown",
    "block/orphan",
    "block/broken",
  ]) {
    const r = await preview(key);
    assert.match(r.content[0].text, /^(PARTIAL|FAIL).*NEXT:/s);
    assert(!r.structuredContent.image);
  }
  assert(!fs.existsSync(join(mod, ".preview")));
});
test("vanilla preview uses one animation frame and extraction keeps the original strip", async (t) => {
  const { run, cwd } = await setup(t);
  const key = "block/blink";
  const r = await run({ action: "preview_model", key });
  const { rgba } = decodePng(
    Buffer.from(r.structuredContent.image.data, "base64"),
  );
  assert(
    rgba.some(
      (v, i) =>
        i % 4 === 0 && v === 0 && rgba[i + 1] === 0 && rgba[i + 2] > 120,
    ),
  );
  assert(
    !rgba.some(
      (v, i) =>
        i % 4 === 0 && v > 120 && rgba[i + 1] === 0 && rgba[i + 2] === 0,
    ),
  );
  const x = await run({ action: "extract_model", key });
  const strip = decodePng(
    fs.readFileSync(
      join(
        cwd,
        x.details.files.find((p) => p.endsWith("blink.png")),
      ),
    ),
  );
  assert.equal(strip.height, 2);
});
test("preview_model accepts reversed inner faces from vanilla without rewriting the model", async (t) => {
  const { run, cwd, parts } = await setup(t);
  const key = "block/cage";
  const preview = await run({ action: "preview_model", key });
  assert.equal(preview.details.elements, 2);
  assert(preview.structuredContent.image.data);
  const x = await run({ action: "extract_model", key });
  assert.equal(
    fs.readFileSync(join(cwd, x.details.model), "utf8"),
    parts["models/block/cage.json"],
  );
});
test("extract_model preserves original JSON, parents, textures and metadata inside the mod", async (t) => {
  const { cwd, run, empty, mod, parts } = await setup(t);
  const args = { action: "extract_model", key: "item/pillar" };
  await assert.rejects(run(args, empty), /NO_BOUND_MOD/);
  const broken = await run({ ...args, key: "block/broken" });
  assert.match(broken.content[0].text, /block\/missing.*NEXT:/s);
  assert(!fs.existsSync(join(mod, ".preview")));
  const r = await run(args);
  const prefix = "your_mods/demo/.preview/vanilla/1.21.1/assets/minecraft/";
  const names = [
    "models/item/pillar.json",
    "models/block/pillar.json",
    "models/block/column.json",
    "textures/block/end.png",
    "textures/block/end.png.mcmeta",
    "textures/block/side.png",
    "textures/block/pillar_top.png",
  ];
  assert.equal(r.details.model, prefix + names[0]);
  assert.deepEqual(
    [...r.details.files].sort(),
    names.map((x) => prefix + x).sort(),
  );
  for (const file of names)
    assert.deepEqual(
      fs.readFileSync(join(cwd, prefix + file)),
      Buffer.from(parts[file]),
    );
  assert((await run(args)).details.cacheHit);
  put(join(cwd, r.details.model), "edited");
  await assert.rejects(run(args), /ASSET_CONFLICT/);
  assert.equal(fs.readFileSync(join(cwd, r.details.model), "utf8"), "edited");
  const flat = await run({ ...args, key: "item/flat" });
  assert.equal(flat.details.files.length, 2);
  assert.equal(
    (await run({ ...args, key: "builtin/generated" })).details.status,
    "PARTIAL",
  );
});
test("model parents, face aliases, tint indices, state variants, overrides and cycles", async (t) => {
  const { run } = await setup(t);
  const model = async (key) => (await run({ action: "model", key })).details;
  const r = await model("minecraft:item/pillar");
  assert.equal(r.textures.particle, "block/side");
  assert.equal(r.textures.alias, "block/end");
  assert(
    r.faces.some(
      (f) =>
        f.face === "north" && f.texture === "block/side" && f.tintindex === 0,
    ),
  );
  assert(r.faces.some((f) => f.face === "up" && f.texture === "block/end"));
  assert.equal((await model("item/alt")).overrides[0].model, "item/pillar");
  assert(
    (await model("block/pillar")).variants.some(
      (v) => v.model === "block/pillar",
    ),
  );
  for (const key of ["item/bad", "item/loop"])
    await assert.rejects(model(key), /cycle/i);
});
test("numbered preview, metadata and lossless batch extraction stay in the mod", async (t) => {
  const { run, cwd, empty } = await setup(t),
    keys = ["item/ruby", "block/end"];
  const r = await run({ action: "preview", keys }, empty);
  assert.equal(r.structuredContent.image.type, "image");
  assert.equal(r.details.items[1].position, 2);
  assert.equal(
    (await run({ action: "info", key: keys[0] })).details.items[0].width,
    3,
  );
  await assert.rejects(
    run({ action: "extract", key: keys[0] }, empty),
    /NO_BOUND_MOD/,
  );
  await assert.rejects(run({ action: "batch", keys: [...keys, "../bad"] }));
  const batch = await run({ action: "batch", keys });
  for (const item of batch.details.items)
    assert.deepEqual(fs.readFileSync(join(cwd, item.png)), sample);
  assert.equal(
    fs.readFileSync(join(cwd, batch.details.items[1].png + ".mcmeta"), "utf8"),
    '{"animation":{}}',
  );
  const again = await run({ action: "extract", key: keys[0] });
  assert(again.details.items[0].cacheHit);
  put(join(cwd, again.details.items[0].png), "edited");
  await assert.rejects(run({ action: "extract", key: keys[0] }), /conflict/i);
});
test("recolor uses exact maps, hue or gradients and respects transparent mask pixels", async (t) => {
  const { mod, read, run } = await setup(t, "process");
  put(join(mod, "mask.png"), pixels(3, [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0]));
  const color = (args) =>
    run({ action: "recolor", source: "a.png", out: "out.png", ...args });
  const r = await color({
    mode: "map",
    map: { "#FF0000": "#0000FF" },
    mask: "mask.png",
  });
  assert.equal(r.details.items[0].changed, 1);
  assert.deepEqual(
    [...read("out.png")],
    [255, 0, 0, 255, 0, 0, 255, 128, 99, 99, 99, 255],
  );
  await color({ mode: "hue", targetColor: "#00CC00" });
  assert.deepEqual(
    [...read("out.png")],
    [0, 255, 0, 255, 0, 255, 0, 128, 99, 99, 99, 255],
  );
  await color({ mode: "gradient", gradient: ["#000000", "#0000FF"] });
  assert.deepEqual([...read("out.png").slice(-4)], [0, 0, 99, 255]);
  await assert.rejects(color({ mode: "hue", targetColor: "#aaaaaa" }), /gray/);
  put(join(mod, "bad.png"), pixels(1, [1, 2, 3, 255]));
  await assert.rejects(
    color({ mode: "map", map: { "#FF0000": "#FFFFFF" }, mask: "bad.png" }),
    /MASK/,
  );
  assert.deepEqual(fs.readFileSync(join(mod, "a.png")), sample);
});
test("batch supports separate outputs, metadata, preflight and path protection", async (t) => {
  const { run, mod } = await setup(t, "process");
  put(join(mod, "a.png.mcmeta"), "{}");
  const job = (out) => ({
    source: "a.png",
    mode: "hue",
    targetColor: "#3388FF",
    out,
  });
  const batch = (jobs) => run({ action: "batch", jobs });
  for (const bad of [
    "../no.png",
    "your_mods/other/b.png",
    "a.png",
    "your_mods/demo/b.png",
  ]) {
    await assert.rejects(batch([job("b.png"), job(bad)]));
    assert(!fs.existsSync(join(mod, "b.png")));
  }
  await assert.rejects(
    batch([job("b.png"), { ...job("c.png"), mask: "missing.png" }]),
  );
  assert(!fs.existsSync(join(mod, "b.png")));
  const r = await batch([job("b.png"), job("your_mods/demo/c.png")]);
  assert.equal(r.details.items.length, 2);
  assert.equal(fs.readFileSync(join(mod, "b.png.mcmeta"), "utf8"), "{}");
});
test("outline defaults to the midpoint between original and full adaptive RGB", async (t) => {
  const { run, read, mod } = await setup(t, "process");
  const source = "cream.png";
  put(
    join(mod, source),
    pixels(16, Array(256).fill([243, 230, 201, 180]).flat()),
  );
  const draw = async (out, options = {}) => {
    const result = await run({ action: "outline", source, out, ...options });
    return { data: read(out), changed: result.details.items[0].changed };
  };
  const original = read(source);
  const half = await draw("default.png");
  assert.deepEqual([...half.data.subarray(0, 4)], [146, 138, 121, 180]);
  assert.equal(half.changed, 60);
  const full = await draw("full.png", { outlineStrength: 1 });
  assert.deepEqual([...full.data.subarray(0, 4)], [49, 46, 40, 180]);
  assert.deepEqual(
    half.data,
    original.map((x, i) => Math.round((x + full.data[i]) / 2)),
  );
  assert.deepEqual(await draw("off.png", { outlineStrength: 0 }), {
    data: original,
    changed: 0,
  });
  assert.deepEqual(
    await draw("explicit.png", { outline: "adaptive", outlineStrength: 0.5 }),
    half,
  );
  const weak = await draw("weak.png", {
    outline: "uniform",
    outlineStrength: 0.25,
  });
  assert.deepEqual([...weak.data.subarray(0, 4)], [214, 203, 177, 180]);
});

test("processing returns one zoom of the saved PNG to direct and Code Mode callers", async (t) => {
  const { run, read, mod } = await setup(t, "process");
  put(
    join(mod, "tile.png"),
    pixels(16, Array(256).fill([100, 110, 120, 255]).flat()),
  );
  for (const options of [
    { action: "outline" },
    { action: "recolor", mode: "map", map: { "#646E78": "#010203" } },
  ]) {
    const r = await run({ ...options, source: "tile.png", out: "after.png" });
    const { image, message, items } = r.structuredContent;
    assert.equal(r.content.length, 2);
    assert.deepEqual(r.content[1], image);
    assert.equal(r.content[0].text, message);
    assert.match(message, /PASS.*after\.png.*16x16.*changed=/);
    assert.deepEqual(items, r.details.items);
    const pic = decodePng(Buffer.from(image.data, "base64"));
    assert.deepEqual([pic.width, pic.height], [384, 384]);
    assert.deepEqual(pic.rgba.subarray(0, 4), read("after.png").subarray(0, 4));
  }
});

test("a batch previews the first twelve outputs and keeps all job results", async (t) => {
  const { run, read } = await setup(t, "process");
  const jobs = Array.from({ length: 13 }, (_, i) => ({
    source: "a.png",
    out: i + ".png",
    outline: "uniform",
    outlineStrength: i / 12,
  }));
  const r = await run({ action: "batch", jobs });
  assert.equal(read("0.png")[0], 255);
  assert.equal(read("6.png")[0], 194);
  assert.equal(read("12.png")[0], 133);
  assert.equal(r.structuredContent.items.length, 13);
  assert.match(r.structuredContent.message, /12 of 13/);
  const pic = decodePng(Buffer.from(r.structuredContent.image.data, "base64"));
  assert.deepEqual([pic.width, pic.height], [4 * 288, 3 * 288]);
  assert.equal(pic.rgba[4 * (152 * pic.width + 20)], 255);
  assert.equal(pic.rgba[4 * (440 * pic.width + 596)], 194);
});

test("invalid outline strength stops the batch before any writes", async (t) => {
  const { mod, run } = await setup(t, "process");
  const job = { source: "a.png", out: "first.png", outline: "adaptive" };
  for (const outlineStrength of [-0.1, 1.01, NaN, "0.5", null]) {
    await assert.rejects(
      run({
        action: "batch",
        jobs: [job, { ...job, out: "last.png", outlineStrength }],
      }),
      /INVALID_OUTLINE_STRENGTH/,
    );
    assert(!fs.existsSync(join(mod, job.out)));
  }
});

test("uniform and adaptive inner outlines use one Minecraft pixel without changing alpha", async (t) => {
  const { mod, read, run } = await setup(t, "process");
  put(
    join(mod, "square.png"),
    pixels(3, Array(9).fill([200, 100, 50, 128]).flat()),
  );
  for (const outline of ["uniform", "adaptive"]) {
    await run({
      action: "outline",
      source: "square.png",
      out: "edge.png",
      outline,
    });
    const buf = read("edge.png");
    assert.equal(buf[16], 200);
    assert(buf[0] < 200);
    assert.equal(buf[3], 128);
    assert.equal(buf.length, 36);
  }
});

test("animation outlines stop at frame edges and preserve metadata and partial alpha", async (t) => {
  const { run, mod, read } = await setup(t, "process");
  put(
    join(mod, "sheet.png"),
    pixels(3, Array(18).fill([100, 110, 200, 160]).flat()),
  );
  const metadata = '{"animation":{"frametime":3}}';
  put(join(mod, "sheet.png.mcmeta"), metadata);
  await run({
    action: "outline",
    outline: "uniform",
    outlineStrength: 1,
    source: "sheet.png",
    out: "lined.png",
  });
  const out = read("lined.png");
  for (let y = 0; y < 6; y++) {
    const i = 4 * (3 * y + 1);
    assert.equal(out[i], y % 3 === 1 ? 100 : 52);
    assert.equal(out[i + 3], 160);
  }
  assert.equal(
    fs.readFileSync(join(mod, "lined.png.mcmeta"), "utf8"),
    metadata,
  );
});
test("unbound lookup, linked output and bad masks report failures without writing", async (t) => {
  const { run, cwd, mod } = await setup(t);
  fs.unlinkSync(join(cwd, ".gamer-agent.local.json"));
  const failure = await run({ action: "search", query: "ruby" });
  assert.equal(failure.details.status, "FAIL");
  assert.match(failure.content[0].text, /NEXT:/);
  const work = await setup(t, "process");
  fs.symlinkSync(mod, join(work.mod, "outside"), "junction");
  await assert.rejects(
    work.run({ action: "outline", source: "a.png", out: "outside/file.png" }),
    /link|junction/,
  );
  assert.equal(fs.existsSync(join(mod, "file.png")), false);
});
test("both art skills cover searching, recoloring and an original drawing option", () => {
  for (const name of ["item-icon", "block-texture"]) {
    const s = fs.readFileSync(
      join(import.meta.dirname, "../.pi/skills", name, "SKILL.md"),
      "utf8",
    );
    assert.match(s, /find_game_asset/);
    assert.match(s, /process_2d_asset/);
    assert.match(s, /draw/i);
  }
});
