import test from "node:test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  rm,
  readdir,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { importTestExtension } from "./extension-test-stubs.mjs";
import { decodePng } from "../.pi/lib/png.ts";
import {
  NbtCompound,
  NbtDouble,
  NbtFile,
  NbtFloat,
  NbtInt,
  NbtList,
  NbtLong,
  NbtString,
  Structure,
} from "../vendor/structure/lodestone.mjs";

// A red wool block with a gold block on top, in a 3 x 2 x 3 structure.
const nbt = Buffer.from(
  "H4sIAAAAAAAAA2WNTwvCMAzFX+3UdR4E8dPs7Nmj11G3KMWuHU1A8NO7VYqggZA/75e8BjCo2L1IAyi5WqrBdrKeRKhZVjWqsx0Jh9EF6pO9SZto6J4xehTt+NXu0Q/d1cf+MRtscsP5j4GeIhcnhU8ojTWLFcrTP6N+GDUzNQVx4ojzjcbuZMVeKLGLAdgz3mT/IbrdAAAA",
  "base64",
);
async function fixture(t) {
  const cwd = await mkdtemp(join(tmpdir(), "structure tools "));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const modPath = join(cwd, "your_mods/isle");
  await mkdir(modPath, { recursive: true });
  await writeFile(join(modPath, "red brick.nbt"), nbt);
  const ctx = {
    cwd,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath } },
      ],
    },
  };
  const all = {};
  for (const name of ["preview-structure", "render-structure-card", "inspect-structure"]) {
    (await importTestExtension("../.pi/extensions/" + name + ".ts")).default({
      registerTool(tool) {
        all[tool.name] = (params = {}) =>
          tool.execute(
            "test",
            { input: "red brick.nbt", ...params },
            undefined,
            undefined,
            ctx,
          );
      },
    });
  }
  return {
    cwd,
    modPath,
    ctx,
    preview: all.preview_structure,
    card: all.render_structure_card,
    inspect: all.inspect_structure,
  };
}
test("a High structure-builder can work alone or alongside the artists", async () => {
  const { discoverAgents } = await import("../.pi/vendor/pi-subagents/src/agents/agents.js");
  const { normalizePublicSubagentExecution } =
    await import("../.pi/vendor/pi-subagents/src/extension/public-execution.js");
  const { agents, agentDiagnostics } = discoverAgents(join(import.meta.dirname, ".."), "project");
  const role = "structure-builder";
  const builder = agents.find((a) => a.name === role);
  assert(builder, JSON.stringify(agentDiagnostics));
  assert.equal(builder.thinking, "high");
  assert.equal(builder.inheritSkills, false);
  assert(builder.subagentOnlyExtensions.some((path) => path.endsWith("grid-artist-write-guard.ts")));
  for (const skill of ["mod-creator", "minecraft-builder-skill"]) {
    const path = join(import.meta.dirname, "..", ".pi", "skills", skill, "SKILL.md");
    assert((await readFile(path, "utf8")).includes(role), skill);
  }
  const tools = new Set();
  for (const file of builder.subagentOnlyExtensions) {
    const ext = await importTestExtension(pathToFileURL(file).href);
    ext.default({ on() {}, registerTool(tool) { tools.add(tool.name); } });
  }
  for (const name of ["find_game_asset", "inspect_game_data", "inspect_structure", "preview_structure"]) {
    assert(builder.tools.includes(name) && tools.has(name), name);
  }
  for (const name of ["render_structure_card", "import_structure", "inspect_world", "subagent"])
    assert(!builder.tools.includes(name), name);
  for (const roles of [[role], [role, "artist-2d", "artist-3d"]]) {
    const tasks = roles.map((agent) => ({ agent, task: "Create the assigned asset" }));
    const result = normalizePublicSubagentExecution({ tasks }, { structuredWorkflows: true });
    assert.ok(result.ok, result.error);
    assert.deepEqual(result.params.tasks, tasks);
  }
});
test("a builder inspects and previews the parent's NBT but cannot deliver a card", async (t) => {
  const { cwd, ctx, modPath, inspect, preview, card } = await fixture(t);
  const parentSession = join(cwd, "parent.jsonl");
  await writeFile(parentSession, JSON.stringify(ctx.sessionManager.getEntries()[0]));
  ctx.sessionManager.getEntries = () => [];
  ctx.sessionManager.getHeader = () => ({ parentSession });
  const info = await inspect({ action: "summary" });
  assert.equal(info.structuredContent.count, 2);
  const png = await preview({ input: "your_mods/isle/red brick.nbt", out: ".preview/scene.png" });
  assert.equal(png.structuredContent.image.mimeType, "image/png");
  assert.deepEqual(await readFile(join(modPath, ".preview/scene.png")),
    Buffer.from(png.structuredContent.image.data, "base64"));
  await assert.rejects(inspect({ input: "../another/house.nbt" }), /STRUCTURE_PATH/);
  await assert.rejects(card({ name: "House" }), /NO_BOUND_MOD/);
  await assert.rejects(card({ name: "House", preview: true }), /NO_BOUND_MOD/);
  const helper = { type: "custom", customType: "game-helper" };
  await writeFile(parentSession, JSON.stringify(helper));
  await assert.rejects(inspect({ action: "summary" }), /NO_BOUND_MOD|HELPER_READ_ONLY/);
});
async function inspection(t) {
  const { modPath, ctx } = await fixture(t);
  const s = new Structure([4, 5, 3]);
  for (let y = 1; y <= 3; y++)
    s.addBlock([1, y, 1], "minecraft:ladder", {
      facing: y === 3 ? "west" : "north",
    });
  s.addBlock([0, 1, 0], "minecraft:air");
  s.addBlock([2, 1, 1], "other:beam");
  const file = join(modPath, "loft.nbt");
  const bytes = Buffer.from(s.writeNbt({ dataVersion: 3955 }));
  await writeFile(file, bytes);
  const ext = await importTestExtension(
    "../.pi/extensions/inspect-structure.ts",
  );
  let tool;
  ext.default({
    registerTool(t) {
      tool = t;
    },
  });
  const run = async (p) => {
    const r = await tool.execute(
      "test",
      { input: "loft.nbt", ...p },
      undefined,
      undefined,
      ctx,
    );
    assert.equal(r.content[0].text, r.structuredContent.message);
    return r.structuredContent;
  };
  return { file, bytes, run };
}
test("inspect_structure lists template entities separately from blocks and reads optional tags", async (t) => {
  const { run, file, bytes } = await inspection(t);
  const action = "entities";
  const empty = await run({ action });
  assert.equal(empty.count, 0);
  assert.deepEqual(empty.entities, []);
  const template = NbtFile.read(bytes);
  const record = (x) => new NbtCompound()
    .set("pos", new NbtList([x + 0.25, 1, 2.5].map(n => new NbtDouble(n))))
    .set("blockPos", new NbtList([x, 1, 2].map(n => new NbtInt(n))))
    .set("nbt", new NbtCompound()
      .set("id", new NbtString("minecraft:allay"))
      .set("Rotation", new NbtList([new NbtFloat(-90), new NbtFloat(12)]))
      .set("example", new NbtLong(9223372036854775807n)));
  template.root.set("entities", new NbtList([record(0), record(1)]));
  const saved = Buffer.from(template.write());
  await writeFile(file, saved);
  const result = await run({ action, limit: 1 });
  assert.equal(result.count, 2);
  assert.equal(result.shown, 1);
  assert.deepEqual(result.entities, [{
    id: "minecraft:allay", pos: [0.25, 1, 2.5], blockPos: [0, 1, 2], rotation: [-90, 12],
  }]);
  assert.match(result.message, /PASS.*Template entities/);
  assert.match(result.message, /minecraft:allay/);
  assert.doesNotMatch(result.message, /example/);
  const full = await run({ action, includeNbt: true });
  assert.equal(full.entities[1].nbt.example, "9223372036854775807");
  assert.match(full.message, /9223372036854775807/);
  assert.equal((await run({ action: "query", includeNbt: true })).blockEntityData.length, 0);
  assert.deepEqual(await readFile(file), saved);
  await assert.rejects(run({ action, site: { terrain: "loft.nbt", at: [0,0,0] } }), /STRUCTURE_ENTITIES/);
  const large = record(2);
  large.getCompound("nbt").set("Note", new NbtString("界".repeat(18000)));
  template.root.set("entities", new NbtList([large]));
  await writeFile(file, template.write());
  const limited = await run({ action, includeNbt: true });
  assert.equal(limited.nbtTruncated, true);
  assert.equal(limited.entities[0].id, "minecraft:allay");
  assert.equal(limited.entities[0].nbt, undefined);
  assert.ok(Buffer.byteLength(limited.message) < 50000);
  template.root.set("pi_site", new NbtString('{"origin":[0,0,0]}'));
  await writeFile(file, template.write());
  await assert.rejects(run({ action, includeNbt: true }), /STRUCTURE_ENTITIES/);
});
test("inspect_structure heightmap reads a site, including water, empty columns and the lowest layer", async (t) => {
  const { run, file } = await inspection(t);
  const site = new Structure([4, 5, 3]);
  site.addBlock([1, 0, 1], "minecraft:gravel");
  site.addBlock([1, 1, 1], "minecraft:water");
  site.addBlock([1, 2, 1], "minecraft:water");
  site.addBlock([1, 3, 1], "minecraft:air");
  site.addBlock([1, 3, 2], "other:beam");
  site.addBlock([2, 2, 2], "minecraft:grass_block");
  site.addBlock([2, 4, 2], "minecraft:oak_leaves");
  const root = site.toNbt({ dataVersion: 3955 });
  const origin = [-9, -4, 15];
  root.set("pi_site", new NbtString(JSON.stringify({ origin })));
  const bytes = Buffer.from(new NbtFile("", root, "gzip").write());
  await writeFile(file, bytes);
  const p = { action: "heightmap", from: [1, 0, 1], to: [2, 4, 2] };
  const r = await run(p);
  assert.equal(r.count, 3);
  assert.deepEqual(r.heightmap.origin, origin);
  assert.deepEqual(r.heightmap.from, p.from);
  assert.deepEqual(r.heightmap.to, p.to);
  assert.deepEqual(r.heightmap.heights, [
    [2, null],
    [3, 4],
  ]);
  assert.deepEqual(r.heightmap.blocks, [
    ["minecraft:water", null],
    ["other:beam", "minecraft:oak_leaves"],
  ]);
  assert.deepEqual(r.grid, {
    columns: "x", firstColumn: 1, vertical: "z", firstRow: 1,
    rows: ["A.", "BC"],
    legend: { A: "minecraft:water", B: "other:beam", C: "minecraft:oak_leaves" },
  });
  assert.match(r.message, /A = minecraft:water[\s\S]*\nA\.\nBC\n/);
  assert.match(r.message, /z=1 2 \.\nz=2 3 4/);
  assert.match(r.message, /^PASS/);
  assert.match(r.message, /-9,-4,15/);
  assert.match(r.message, /minecraft:water/);
  const ground = await run({ ...p, ignore: ["water", "minecraft:oak_leaves"] });
  assert.deepEqual(ground.heightmap.heights, [
    [0, null],
    [3, 2],
  ]);
  assert.equal(ground.heightmap.blocks[0][0], "minecraft:gravel");
  assert.equal(ground.grid.legend[ground.grid.rows[0][0]], "minecraft:gravel");
  assert.equal(ground.grid.legend[ground.grid.rows[1][1]], "minecraft:grass_block");
  assert.doesNotMatch(ground.message, /minecraft:water/);
  const empty = await run({
    ...p,
    from: [1, 1, 1],
    to: [2, 1, 1],
    ignore: ["water"],
  });
  assert.equal(empty.count, 0);
  assert.deepEqual(empty.heightmap.heights, [[null, null]]);
  assert.deepEqual(empty.grid.rows, [".."]);
  assert.deepEqual(empty.grid.legend, {});
  assert.match(empty.message, /^PASS/);
  assert.deepEqual(await readFile(file), bytes);
});
test("inspect_structure heightmap accepts ordinary NBT and preserves local bounds", async (t) => {
  const { run } = await inspection(t);
  const action = "heightmap";
  const { heightmap, count } = await run({ action });
  assert.equal(count, 2);
  assert.equal(heightmap.origin, undefined);
  assert.deepEqual(heightmap.from, [0, 0, 0]);
  assert.deepEqual(heightmap.to, [3, 4, 2]);
  assert.equal(heightmap.heights[1][1], 3);
  assert.equal(heightmap.blocks[1][1], "minecraft:ladder");
  assert.equal(heightmap.heights[0][0], null);
  const clipped = await run({ action, from: [1, 0, 1], to: [1, 2, 1] });
  assert.deepEqual(clipped.heightmap.heights, [[2]]);
  await assert.rejects(
    run({ action, from: [2, 1, 1], to: [1, 3, 1] }),
    /STRUCTURE_RANGE/,
  );
});
test("heightmap uses one symbol per block ID and keeps the full data beyond grid limits", async (t) => {
  const { run, file } = await inspection(t);
  const site = new Structure([201, 2, 1]);
  site.addBlock([0, 0, 0], "minecraft:oak_log", { axis: "x" });
  site.addBlock([1, 1, 0], "minecraft:oak_log", { axis: "z" });
  for (let x = 2; x < 64; x++) site.addBlock([x, 0, 0], "other:tile_" + x);
  await writeFile(file, site.writeNbt({ dataVersion: 3955 }));
  const read = (x) => run({ action: "heightmap", to: [x, 1, 0] });
  const surface = await read(62);
  assert.equal(surface.grid.rows[0].slice(0, 2), "AA");
  assert.equal(Object.keys(surface.grid.legend).length, 62);
  assert.equal(surface.grid.legend.A, "minecraft:oak_log");
  const dense = await read(63);
  assert.equal(dense.grid, undefined);
  assert.match(dense.message, /other:tile_63/);
  assert.equal(dense.heightmap.blocks[0][63], "other:tile_63");
  const wide = await run({ action: "heightmap", to: [200, 0, 0], ignore: ["other:tile_63"] });
  assert.equal(wide.grid, undefined);
  assert.equal(wide.heightmap.heights[0].length, 201);
});
test("heightmap keeps every column in Code Mode when the text preview is truncated", async (t) => {
  const { run, file } = await inspection(t);
  const site = new Structure([160, 1, 160]);
  site.addBlock([159, 0, 159], "minecraft:sand");
  await writeFile(file, site.writeNbt({ dataVersion: 3955 }));
  const r = await run({ action: "heightmap" });
  assert.equal(r.count, 1);
  assert.equal(r.heightmap.blocks[159][159], "minecraft:sand");
  assert.equal(r.heightmap.heights[159][159], 0);
  assert.equal(r.grid.legend[r.grid.rows[159][159]], "minecraft:sand");
  assert.match(r.message, /Truncated/);
  assert.ok(Buffer.byteLength(r.message) < 50000);
});
test("inspect_structure reads multiple routes from the current NBT without editing it", async (t) => {
  const { run, file } = await inspection(t);
  const s = new Structure([5, 6, 1]);
  for (let x = 0; x < 5; x++) s.addBlock([x, 0, 0], "minecraft:stone");
  s.addBlock([2, 1, 0], "minecraft:oak_door", { open: "false", half: "lower" });
  s.addBlock([2, 2, 0], "minecraft:oak_door", { open: "false", half: "upper" });
  const bytes = Buffer.from(s.writeNbt({ dataVersion: 3955 }));
  await writeFile(file, bytes);
  const p = {
    action: "reachability",
    start: [0, 1, 0],
    targets: [
      [1, 1, 0],
      [4, 1, 0],
    ],
  };
  const r = await run(p);
  assert.match(r.message, /^WARN.*static/i);
  assert.equal(r.reachableCount, 2);
  assert.deepEqual(
    r.targets.map((t) => t.reachable),
    [true, false],
  );
  assert.deepEqual(r.targets[1].nearestReachable, [1, 1, 0]);
  const opened = await run({ ...p, openDoors: true });
  assert.match(opened.message, /^PASS/);
  assert.equal(opened.targets[1].reachable, true);
  assert.deepEqual(await readFile(file), bytes);
  await assert.rejects(
    run({ ...p, start: [-1, 1, 0] }),
    /STRUCTURE_REACHABILITY.*start/,
  );
  await assert.rejects(
    run({ ...p, targets: undefined }),
    /STRUCTURE_REACHABILITY.*target/,
  );
  s.addBlock([2, 1, 0], "other:beam");
  await writeFile(file, Buffer.from(s.writeNbt({ dataVersion: 3955 })));
  assert.match((await run(p)).message, /^PARTIAL[\s\S]*other:beam[\s\S]*NEXT:/);
});

test("inspect_structure counts material IDs, not variants, and reports missing preview data without writing", async (t) => {
  const { run, file, bytes } = await inspection(t);
  const r = await run({ input: "your_mods/isle/loft.nbt", action: "summary" });
  assert.deepEqual(r.size, [4, 5, 3]);
  assert.equal(r.count, 5);
  assert.equal(r.materials["minecraft:ladder"], 3);
  assert.equal(r.materials["minecraft:air"], 1);
  assert(r.missing.includes("other:beam"));
  assert(!r.missing.includes("minecraft:ladder"));
  assert.deepEqual(await readFile(file), bytes);
  await assert.rejects(run({ input: "../bad.nbt" }), /STRUCTURE_PATH/);
  await writeFile(file, "not NBT");
  await assert.rejects(run({}), /STRUCTURE_NBT/);
});
test("inspect_structure filters a region, groups equal vertical runs and distinguishes explicit air from empty positions", async (t) => {
  const { run } = await inspection(t);
  const r = await run({ action: "query", block: "ladder" });
  assert.equal(r.count, 3);
  assert.equal(r.runs.length, 2);
  assert.match(r.message, /y=1\.\.2.*facing=north/);
  const short = await run({
    action: "query",
    from: [1, 2, 1],
    to: [1, 4, 1],
    block: "minecraft:ladder",
  });
  assert.equal(short.count, 2);
  assert.equal(
    (await run({ action: "query", pos: [0, 1, 0] })).runs[0].state,
    "minecraft:air",
  );
  assert.equal((await run({ action: "query", pos: [0, 2, 0] })).count, 0);
  assert.match(
    (await run({ action: "query", block: "stone" })).message,
    /^PASS.*0/,
  );
  await assert.rejects(
    run({ action: "query", pos: [8, 1, 0] }),
    /STRUCTURE_RANGE/,
  );
});
test("inspect_structure query returns opt-in block entity data by position without changing groups", async (t) => {
  const { run, file } = await inspection(t);
  const template = new Structure([3, 3, 1]);
  const rows = [[0, 0, 0], [0, 1, 0], [1, 0, 0]].map((pos, i) => {
    const table = "demo:chests/supplies_" + i;
    const tag = new NbtCompound()
      .set("id", new NbtString("minecraft:chest"))
      .set("LootTable", new NbtString(table))
      .set("LootTableSeed", new NbtLong(9223372036854775807n));
    template.addBlock(pos, "minecraft:chest", { facing: "north" }, tag);
    return { pos, nbt: { id: "minecraft:chest", LootTable: table, LootTableSeed: "9223372036854775807" } };
  });
  template.addBlock([2, 0, 0], "minecraft:stone");
  const bytes = Buffer.from(template.writeNbt({ dataVersion: 3955 }));
  await writeFile(file, bytes);
  const params = { action: "query", block: "chest", limit: 1 };
  const plain = await run(params);
  assert.equal(plain.blockEntityData, undefined);
  assert.doesNotMatch(plain.message, /LootTable/);
  const result = await run({ ...params, includeNbt: true });
  assert.deepEqual(result.runs, plain.runs);
  assert.equal(result.count, 3);
  assert.equal(result.shown, 2);
  assert.deepEqual(result.blockEntityData, rows.slice(0, 2));
  assert.match(result.message, /Block entities.*\[0,1,0\].*supplies_1/s);
  assert.doesNotMatch(result.message, /supplies_2/);
  const single = (pos) => run({ action: "query", pos, includeNbt: true });
  assert.deepEqual((await single([1, 0, 0])).blockEntityData, [rows[2]]);
  assert.deepEqual((await single([2, 0, 0])).blockEntityData, []);
  assert.deepEqual((await single([2, 2, 0])).blockEntityData, []);
  assert.equal((await run({ action: "summary", includeNbt: true })).blockEntityData, undefined);
  assert.deepEqual(await readFile(file), bytes);
});
test("inspect_structure bounds NBT output and omits it for world snapshots and site queries", async (t) => {
  const { run, file } = await inspection(t);
  const site = new Structure([2, 1, 1]);
  const tag = new NbtCompound().set("note", new NbtString("界".repeat(18000)));
  site.addBlock([0, 0, 0], "minecraft:barrel", undefined, tag);
  site.addBlock([1, 0, 0], "minecraft:barrel", undefined,
    new NbtCompound().set("note", new NbtString("private")));
  const query = { action: "query", includeNbt: true };
  await writeFile(file, site.writeNbt({ dataVersion: 3955 }));
  const result = await run(query);
  assert.match(result.message, /Truncated/);
  assert.ok(Buffer.byteLength(result.message) <= 50000);
  assert.ok(Buffer.byteLength(JSON.stringify(result.blockEntityData)) <= 50000);
  const root = site.toNbt({ dataVersion: 3955 });
  root.set("pi_site", new NbtString(JSON.stringify({ origin: [3, 0, 3] })));
  await writeFile(file, new NbtFile("", root, "gzip").write());
  const snapshot = await run(query);
  const combined = await run({ ...query, input: "red brick.nbt", site: { terrain: "loft.nbt", at: [3, 0, 3] } });
  for (const r of [snapshot, combined]) {
    assert.equal(r.blockEntityData, undefined);
    assert.doesNotMatch(r.message, /private|界/);
  }
});
test("inspect_structure reads horizontal and vertical slices, including edges", async (t) => {
  const { run } = await inspection(t);
  for (const [axis, at, count] of [
    ["y", 1, 3],
    ["x", 1, 3],
    ["z", 1, 4],
    ["z", 2, 0],
  ]) {
    const r = await run({ action: "slice", axis, at });
    assert.equal(r.count, count);
    assert(r.message.includes(axis + "=" + at));
  }
  const y = await run({ action: "slice", axis: "y", at: 1 });
  assert.equal(y.grid.rows.length, 3);
  assert.equal(y.grid.rows[0].length, 4);
  assert.equal(y.grid.legend[y.grid.rows[0][0]], "minecraft:air");
  assert.equal(y.grid.legend[y.grid.rows[1][2]], "other:beam");
  assert.equal(y.grid.rows[2][3], ".");
  const z = await run({ action: "slice", axis: "z", at: 1 });
  assert.equal(
    z.grid.legend[z.grid.rows[1][1]],
    "minecraft:ladder[facing=west]",
  );
  assert.equal(z.grid.rows[4][1], ".");
  await assert.rejects(
    run({ action: "slice", axis: "y", at: 5 }),
    /STRUCTURE_RANGE/,
  );
  await assert.rejects(run({ action: "slice" }), /STRUCTURE_SLICE/);
  await assert.rejects(
    run({
      action: "slice",
      axis: "x",
      at: 1,
      from: [2, 0, 0],
    }),
    /STRUCTURE_RANGE/,
  );
});
test("real preview returns pixels in both contexts, saves only on request and honors the camera and night lighting", async (t) => {
  const { preview, modPath } = await fixture(t);
  const a = await preview();
  assert.match(a.content[0].text, /^PASS/);
  assert.doesNotMatch(a.content[0].text, /localhost|127\.0\.0\.1|https?:/);
  assert.deepEqual(a.content[1], a.structuredContent.image);
  assert.equal(a.content[1].mimeType, "image/png");
  const { width, height, rgba } = decodePng(
    Buffer.from(a.content[1].data, "base64"),
  );
  assert(width >= 768 && height >= 512);
  assert(
    rgba[2] > 100 && rgba[2] > rgba[0],
    "first daylight render has a blue sky",
  );
  let red = 0,
    gold = 0,
    top = height,
    bottom = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i] > rgba[i + 2] * 1.3) {
      const y = Math.floor(i / 4 / width);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    if (rgba[i] > rgba[i + 1] * 1.8 && rgba[i] > rgba[i + 2] * 1.8) red++;
    if (rgba[i] > 100 && rgba[i + 1] > 100 && rgba[i + 1] > rgba[i + 2] * 1.5)
      gold++;
  }
  assert(red > 500 && gold > 500, JSON.stringify({ red, gold }));
  assert(
    bottom - top > height * 0.72 && top > 0 && bottom < height - 1,
    "frame the blocks without empty margins or clipping",
  );
  assert.deepEqual(await readdir(modPath), ["red brick.nbt"]);
  const b = await preview({
    input: "your_mods/isle/red brick.nbt",
    out: ".preview/detail.png",
    camera: [2, 2, 5],
    target: [1, 1, 1],
    lighting: "night",
  });
  assert.notEqual(b.content[1].data, a.content[1].data);
  const sky = decodePng(Buffer.from(b.content[1].data, "base64")).rgba;
  assert(sky[2] > sky[0] && sky[2] < rgba[2], "night sky has a darker blue");
  assert.equal(
    (await readFile(join(modPath, ".preview/detail.png"))).toString("base64"),
    b.content[1].data,
  );
  assert.match(b.content[0].text, /your_mods\/isle\/\.preview\/detail.png/);
});
test("preview_structure hides inclusive boxes only in the requested image", async (t) => {
  const { preview, modPath } = await fixture(t);
  const scene = new Structure([3, 2, 1]);
  const src = join(modPath, "room.nbt");
  const view = { input: "room.nbt", camera: [1.5, 6, 1.5], target: [1.5, 0.5, 0.5] };
  for (let x = 0; x < 3; x++) scene.addBlock([x, 0, 0], "minecraft:red_concrete");
  await writeFile(join(modPath, "floor.nbt"), scene.writeNbt({ dataVersion: 3955 }));
  for (let x = 0; x < 3; x++) scene.addBlock([x, 1, 0], "minecraft:gold_block");
  const original = Buffer.from(scene.writeNbt({ dataVersion: 3955 }));
  await writeFile(src, original);
  const full = await preview(view);
  const hide = [
    { from: [1, 1, 0], to: [0, 1, 0] },
    { from: [2, 1, 0], to: [2, 1, 0] },
  ];
  const cut = await preview({ ...view, hide, out: ".preview/cut.png" });
  const pixels = (r) => r.structuredContent.image.data;
  assert(pixels(cut) !== pixels(full), "the roof is still visible");
  assert(pixels(cut) === pixels(await preview({ ...view, input: "floor.nbt" })));
  assert.match(cut.structuredContent.message, /Cutaway preview only/);
  assert.equal((await readFile(join(modPath, ".preview/cut.png"))).toString("base64"), pixels(cut));
  assert((await preview({ ...view, hide })).details.reused);
  assert(pixels(await preview({ ...view, hide: [] })) === pixels(full));
  assert.deepEqual(await readFile(src), original);
});
test("preview_structure rejects incomplete and fractional cutaway corners", async (t) => {
  const { preview } = await fixture(t);
  for (const hide of [[{ from: [0, 0, 0] }], [{ from: [0, 1, 0], to: [1.5, 2, 3] }]])
    await assert.rejects(preview({ hide }), /STRUCTURE_HIDE.*integer/);
});
test("preview_structure reuses a PNG for a new output path but not for a changed scene or session", async (t) => {
  const { preview, modPath, ctx } = await fixture(t);
  const first = await preview();
  const again = await preview({
    input: "your_mods/isle/red brick.nbt",
    lighting: "day",
    out: ".preview/second.png",
  });
  assert.match(again.structuredContent.message, /Reused PNG/);
  assert.deepEqual(again.structuredContent.image, first.structuredContent.image);
  assert.equal(
    (await readFile(join(modPath, ".preview/second.png"))).toString("base64"),
    first.structuredContent.image.data,
  );
  const night = await preview({ lighting: "night" });
  assert.doesNotMatch(night.structuredContent.message, /Reused PNG/);
  assert.notEqual(night.structuredContent.image.data, first.structuredContent.image.data);
  const replacement = new Structure([3, 2, 3]);
  replacement.addBlock([1, 0, 1], "minecraft:grass_block");
  await writeFile(join(modPath, "red brick.nbt"), replacement.writeNbt({ dataVersion: 3955 }));
  const changed = await preview();
  assert.doesNotMatch(changed.structuredContent.message, /Reused PNG/);
  assert.notEqual(changed.structuredContent.image.data, first.structuredContent.image.data);
  ctx.sessionManager = { ...ctx.sessionManager };
  assert.doesNotMatch((await preview()).structuredContent.message, /Reused PNG/);
});
test("ordinary grass is visible without an explicit snowy state and preview leaves NBT untouched", async (t) => {
  const { preview, modPath } = await fixture(t);
  const field = new Structure([5, 1, 5]);
  for (let x = 0; x < 5; x++)
    for (let z = 0; z < 5; z++)
      field.addBlock([x, 0, z], "minecraft:grass_block");
  const src = join(modPath, "grass.nbt");
  const original = Buffer.from(field.writeNbt({ dataVersion: 3955 }));
  await writeFile(src, original);
  const result = await preview({ input: "grass.nbt" });
  const { rgba } = decodePng(Buffer.from(result.content[1].data, "base64"));
  let green = 0;
  for (let i = 0; i < rgba.length; i += 4)
    if (rgba[i + 1] > rgba[i] && rgba[i + 1] > rgba[i + 2] * 1.3) green++;
  assert(green > 5000, "grass surface should cover the center of the preview");
  assert.deepEqual(await readFile(src), original);
});
test("the slope example previews the shop and supports route estimates without a world", async (t) => {
  const { modPath, cwd, preview, inspect, card } = await fixture(t);
  const { readSiteCard } = await import("../tools/structure/import-site.mjs");
  const build = (recipe, name) => execFileSync(process.execPath, [
    join(import.meta.dirname, "../tools/structure/run-build.mjs"),
    join(import.meta.dirname, "../reference", recipe),
    "--name", name, "--out-dir", modPath,
  ], { encoding: "utf8" });
  build("waystation_merchant/build.mjs", "shop");
  const output = build("structure/waystation/slope.mjs", "slope");
  const site = { terrain: "slope.nbt", at: [-4, 64, -4], rotation: 270 };
  assert.ok(output.includes(JSON.stringify(site.at)));
  const input = "shop.nbt";
  const view = await preview({ input, ...site });
  assert.equal(view.structuredContent.image.mimeType, "image/png");
  assert.equal(view.structuredContent.stats.outside, 0);
  const route = (openDoors) => inspect({
    input, site, action: "reachability", start: [-5, 64, 0],
    targets: [[-1, 65, 0]], openDoors,
  });
  assert.equal((await route(true)).structuredContent.targets[0].reachable, true);
  assert.equal((await route(false)).structuredContent.targets[0].reachable, false);
  const result = await card({ input, ...site, name: "Shop on a slope" });
  const page = await readFile(join(cwd, result.details.path), "utf8");
  assert.throws(() => readSiteCard(page), /SITE_CARD: The world/);
  await assert.rejects(preview({ input, ...site, terrain: input }), /simulation recipe/);
});
test("interactive card returns both links, escapes titles and updates the same page without losing feedback", async (t) => {
  const { card, cwd } = await fixture(t);
  const p = { name: "House <script>1</script>" };
  const r = await card(p);
  assert.match(r.content[0].text, /^PASS/);
  assert.match(r.content[0].text, /your_mods\/isle\/red%20brick.nbt/);
  assert.match(r.content[0].text, /href="structure-.*\.modpage\.html"/);
  const f = join(cwd, r.details.path);
  const page = await readFile(f, "utf8");
  assert.match(page, /data-mc-structure/);
  assert.doesNotMatch(page, /<script>1|localhost|127\.0\.0\.1/);
  const feedback =
    '<script type="application/json" id="pi-page-feedback">{"comments":[{"text":"more"}]}</script>';
  await writeFile(f, page.replace("</body>", feedback + "</body>"));
  assert.equal((await card({ name: "New name" })).details.path, r.details.path);
  assert((await readFile(f, "utf8")).includes(feedback));
});
test("offline Mod Page renders an interactive card and keeps untrusted scripts disabled", async (t) => {
  const { card, cwd, modPath } = await fixture(t);
  const pier = new Structure([128, 1, 96]);
  for (let x = 0; x < 128; x++)
    for (let z = 0; z < 96; z++)
      pier.addBlock([x, 0, z], "minecraft:oak_planks");
  await writeFile(
    join(modPath, "pier.nbt"),
    pier.writeNbt({ dataVersion: 3955 }),
  );
  const r = await card({ input: "pier.nbt", name: "Pier", lang: "en-US" });
  const html = await readFile(join(cwd, r.details.path), "utf8");
  const { chromium } = createRequire(
    new URL("../../pi-desktop/package.json", import.meta.url),
  )("playwright-core");
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(6500);
  await page.context().setOffline(true);
  await page.goto(
    new URL("../editors/minecraft_mod_page/index.html", import.meta.url).href,
  );
  await page.evaluate(
    ({ html, path }) => {
      // An embedded editor may have no idle time while it opens a large card.
      window.requestIdleCallback = () => 1;
      addEventListener("message", ({ data: m }) => {
        if (m.type === "editor:readFile")
          postMessage(
            {
              type: "editor:fileContent",
              requestId: m.requestId,
              data: html + "<script>window.unsafe=true</script>",
              revision: "r1",
            },
            "*",
          );
      });
      postMessage({ type: "editor:init", writable: true, file: { path } }, "*");
    },
    { html, path: r.details.path },
  );
  const canvas = page.locator("[data-ready=true] canvas");
  const shot = () => canvas.screenshot();
  const first = await shot();
  assert.equal(await page.evaluate(() => window.unsafe), undefined);
  await canvas.hover();
  await page.mouse.wheel(0, -200);
  await page.waitForTimeout(220);
  assert.notDeepEqual(await shot(), first);
  await page.locator("[data-view=reset]").click();
  await page.waitForTimeout(220);
  assert.deepEqual(await shot(), first);
  const night = page.locator("[data-view=night]");
  await night.click();
  await page.waitForTimeout(220);
  assert.notDeepEqual(await shot(), first);
  await night.click();
  assert.equal(await night.getAttribute("aria-pressed"), "false");
});
test("both tools reject escapes and unreadable structure files before starting a browser", async (t) => {
  const { card, preview, modPath } = await fixture(t);
  await writeFile(join(modPath, "bad.nbt"), "bad data");
  for (const use of [card, preview]) {
    for (const input of [
      "../other/v.nbt",
      "your_mods/else/v.nbt",
      "missing.nbt",
      "bad.nbt",
    ])
      await assert.rejects(
        use({ input, name: "Test" }),
        /STRUCTURE_(PATH|FILE|NBT)/,
      );
  }
  await assert.rejects(preview({ out: "../outside.png" }), /STRUCTURE_PATH/);
  await assert.rejects(preview({ out: "red brick.nbt" }), /STRUCTURE_PATH/);
});
