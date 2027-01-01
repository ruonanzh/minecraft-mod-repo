import { crc32, deflateSync } from "node:zlib";
import assert from "node:assert/strict";
import test from "node:test";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  readdir,
  rm,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { importTestExtension } from "./extension-test-stubs.mjs";
import { decodePng } from "../.pi/lib/png.ts";

const grid = `palette gem
. = transparent
a = #EEAA11
b = #292234
c = #FFFFCC
sprite stone 4x3
.aa.
aaaa
aaaa
shade bevel 0 0 4 3 b a c
end`;
const file = "your_mods/example/.preview/gem";
async function setup(t) {
  const cwd = await mkdtemp(join(tmpdir(), "art-test-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const modPath = join(cwd, "your_mods/example");
  const dir = join(modPath, ".preview");
  await mkdir(dir, { recursive: true });
  await writeFile(join(cwd, file + ".sprite"), grid);
  const entry = { type: "custom", customType: "mod", data: { modPath } };
  const ctx = {
    cwd,
    sessionManager: { getEntries: () => [entry], getHeader: () => ({}) },
  };
  const tools = {};
  for (const name of ["preview-art", "render-art-card"]) {
    const ext = await importTestExtension("../.pi/extensions/" + name + ".ts");
    ext.default({
      registerTool: (tool) => {
        tools[tool.name] = tool;
      },
    });
  }
  const run = (name, p, c = ctx) =>
    tools[name].execute("test", p, undefined, undefined, c);
  const preview = (params = {}, c) =>
    run("preview_art", { input: file + ".sprite", ...params }, c);
  const card = (params = {}, c) =>
    run(
      "render_art_card",
      {
        input: file + ".png",
        kind: "item",
        id: "gem",
        name: "Amethyst <gem>",
        lang: "zh-CN",
        ...params,
      },
      c,
    );
  return { ctx, cwd, modPath, dir, preview, card, entry, tools };
}
const image = (r) =>
  decodePng(
    Buffer.from(r.content.find((c) => c.type === "image").data, "base64"),
  );
test("grid, lighting, PNG export and all views stay independent of delivery", async (t) => {
  const { preview, dir } = await setup(t);
  const a = image(await preview({ view: "original", out: file + ".png" }));
  assert.equal(a.width, 4);
  assert.equal(a.height, 3);
  assert.equal(a.rgba[3], 0);
  assert(
    new Set(Array.from({ length: 12 }, (_, i) => a.rgba.readUInt32BE(i * 4)))
      .size > 2,
  );
  const png = file + ".png";
  const zoom = image(await preview({ input: png, view: "zoom", scale: 3 }));
  assert.equal(zoom.width, 12);
  assert.equal(zoom.height, 9);
  const tile = image(await preview({ input: png, view: "tile", scale: 1 }));
  assert.equal(tile.width, 12);
  assert.equal(tile.height, 9);
  for (const view of ["inventory", "cube"]) {
    const result = image(await preview({ input: png, view }));
    assert(result.width > 4 && result.rgba.some((v) => v));
  }
  assert.deepEqual((await readdir(dir)).sort(), ["gem.png", "gem.sprite"]);
});
test("agent previews enlarge individual regions without changing original or explicit scales", async (t) => {
  const { preview, cwd } = await setup(t);
  const cells = Array(16).fill("r".repeat(16)).join("\n");
  await writeFile(
    join(cwd, file + ".sprite"),
    "palette p\nr = #FF0000\nsprite icon 16x16\n" + cells + "\nend",
  );
  const size = async (view, scale) => {
    const { width, height } = image(await preview({ view, scale }));
    return [width, height];
  };
  assert.deepEqual(await size("zoom"), [384, 384]);
  assert.deepEqual(await size("tile"), [768, 768]);
  assert.deepEqual(await size("cube"), [512, 512]);
  const slot = image(await preview({ view: "inventory" }));
  assert.deepEqual([slot.width, slot.height], [864, 288]);
  const red = (x, y) =>
    slot.rgba.readUInt32BE((y * slot.width + x) * 4) === 0xff0000ff;
  assert(red(304, 16) && red(559, 271) && !red(303, 16) && !red(560, 271));
  assert.deepEqual(await size("original"), [16, 16]);
  assert.deepEqual(await size("inventory", 1), [54, 18]);
  assert.deepEqual(await size("zoom", 12), [192, 192]);
  const rows = Array(18).fill("r".repeat(20)).join("\n");
  await writeFile(
    join(cwd, file + ".sprite"),
    "palette p\nr = #FF0000\nsprite icon 20x18\n" + rows + "\nend",
  );
  assert.deepEqual(await size("zoom"), [400, 360]);
});
test("card delivery pairs the actual PNG and card in chat and links the card from the result page", async (t) => {
  const { preview, card } = await setup(t);
  const input = ".preview/ice (2).png";
  await preview({ out: input });
  const first = await card({ input, name: "冰晶" });
  const text = first.content[0].text;
  assert.ok(
    text.includes("![冰晶](your_mods/example/.preview/ice%20%282%29.png)"),
    text,
  );
  assert.ok(
    text.includes(
      "[打开冰晶设计卡](your_mods/example/.preview/art-gem.modpage.html)",
    ),
  );
  assert.ok(text.includes('<a href="art-gem.modpage.html">冰晶设计卡</a>'));
  const again = await card({
    input: "your_mods/example/" + input,
    name: "Ice & Snow",
    kind: "block",
    lang: "en-US",
  });
  assert.equal(again.details.path, first.details.path);
  assert.match(again.content[0].text, /Ice &amp; Snow design card<\/a>/);
  assert.ok(again.content[0].text.includes("[Open Ice & Snow design card]("));
});
test("entity cards keep the texture and previous version without item or cube views", async (t) => {
  const { dir, cwd, tools, preview, card } = await setup(t);
  const input = file + ".png";
  await preview({ out: input });
  const first = await readFile(join(cwd, input), "base64");
  const params = { kind: "entity", lang: "en-US" };
  const result = await card(params);
  const saved = () => readFile(join(dir, "art-gem.modpage.html"), "utf8");
  assert.equal((await saved()).match(/<figure>/g)?.length, 1);
  assert.ok(tools.render_art_card.parameters.kind.members.some((v) => v.value === "entity"));
  assert.match(result.content[0].text, /art-gem\.modpage\.html/);
  await writeFile(join(cwd, file + ".sprite"), grid.replace("#EEAA11", "#33AA77"));
  await preview({ out: input });
  await card(params);
  const updated = await saved();
  assert.equal(updated.match(/<figure>/g)?.length, 2);
  assert.ok(updated.includes('data-previous src="data:image/png;base64,' + first + '"'));
  assert.doesNotMatch(updated, /Inventory preview|Cube preview|Tiling/);
});
test("same card updates in place with previous PNG and player comments", async (t) => {
  const { cwd, dir, preview, card } = await setup(t);
  await preview({ out: file + ".png" });
  const target = join(dir, "art-gem.modpage.html");
  await card();
  const old = await readFile(target, "utf8");
  assert.match(old, /Amethyst &lt;gem&gt;/);
  assert.match(old, /<textarea name="feedback"/);
  assert.doesNotMatch(old, /<script/i);
  const original = (await readFile(join(dir, "gem.png"))).toString("base64");
  const feedback =
    '<script type="application/json" id="pi-page-feedback">{"controls":{"feedback":"lighter"}}</script>';
  await writeFile(target, old.replace("</body>", feedback + "</body>"));
  await writeFile(
    join(cwd, file + ".sprite"),
    grid.replace("EEAA11", "2255AA"),
  );
  await preview({ out: file + ".png" });
  await assert.rejects(card(), /FEEDBACK/);
  await card({ consumeFeedback: true });
  const page = await readFile(target, "utf8");
  assert(page.includes(original));
  assert(!page.includes("pi-page-feedback"));
  assert(
    page.includes((await readFile(join(dir, "gem.png"))).toString("base64")),
  );
  assert.equal(
    (await readdir(dir)).filter((n) => n.endsWith(".html")).length,
    1,
  );
  await card({ kind: "block", id: "wall", lang: "en-US" });
  assert.match(
    await readFile(join(dir, "art-wall.modpage.html"), "utf8"),
    /3.*3.*[Tt]il/,
  );
});
test("unbound parent cannot authorize preview, invalid grid and file boundaries", async (t) => {
  const { ctx, cwd, entry, preview, card, dir } = await setup(t);
  const parent = join(cwd, "parent.jsonl");
  await writeFile(parent, JSON.stringify({ type: "session" }));
  const child = {
    cwd,
    sessionManager: {
      getEntries: () => [],
      getHeader: () => ({ parentSession: parent }),
    },
  };
  await assert.rejects(preview({ out: file + ".png" }, child), /NO_BOUND_MOD/);
  await assert.rejects(card({}, child));
  await assert.rejects(preview({ input: "../other.png" }));
  await assert.rejects(preview({ out: "your_mods/other/file.png" }));
  await assert.rejects(card({ id: "../other" }));
  await assert.rejects(
    preview(
      {},
      {
        ...ctx,
        sessionManager: {
          getEntries: () => [
            entry,
            { type: "custom", customType: "game-helper" },
          ],
        },
      },
    ),
  );
  await symlink(cwd, join(dir, "link"), "junction");
  await assert.rejects(
    preview({ out: file.replace("gem", "link/escape.png") }),
  );
  await writeFile(join(dir, "gem.sprite"), grid.replace("aaaa", "aa"));
  await assert.rejects(preview(), /SPRITE/);
});
test("artist discovery keeps model textures together and delivery with the parent", async () => {
  const pi = join(import.meta.dirname, "../.pi");
  const { discoverAgents } =
    await import("../.pi/vendor/pi-subagents/src/agents/agents.js");
  const settings = JSON.parse(
    await readFile(join(pi, "settings.json"), "utf8"),
  );
  assert(settings.packages.includes("./vendor/pi-subagents"));
  const { agents, agentDiagnostics } = discoverAgents(
    join(pi, ".."),
    "project",
  );
  for (const name of ["item-icon", "block-texture", "entity-texture", "entity-model", "block-model"]) {
    const skill = await readFile(join(pi, "skills", name, "SKILL.md"), "utf8");
    const model = name === "block-model";
    const entity = name.startsWith("entity-");
    const role = entity ? "entity-artist" : model ? "artist-3d" : "artist-2d";
    const artist = agents.find((a) => a.name === role);
    assert(artist, JSON.stringify(agentDiagnostics));
    assert.equal(artist.thinking, entity ? "high" : "low");
    assert.equal(artist.inheritSkills, false);
    assert(skill.includes(role));
    for (const tool of ["preview_art", "find_game_asset", "process_2d_asset"])
      assert(artist.tools.includes(tool));
    assert(artist.tools.includes("preview_model"));
    assert(artist.subagentOnlyExtensions.some((path) => path.endsWith("preview-model.ts")));
    assert(!artist.tools.includes("render_art_card"));
    if (!name.endsWith("-model")) assert.match(skill, /render_art_card/);
    for (const path of artist.subagentOnlyExtensions) await readFile(path);
  }
  const creator = await readFile(join(pi, "skills/mod-creator/SKILL.md"), "utf8");
  assert.match(creator, /`tasks`/);
  assert.doesNotMatch(creator, /async:\s*true/);
  const { normalizePublicSubagentExecution } =
    await import("../.pi/vendor/pi-subagents/src/extension/public-execution.js");
  assert.match(creator, /`entity-artist`/);
  for (const roles of [["artist-3d"], ["artist-2d", "artist-3d"], ["entity-artist"], ["artist-2d", "entity-artist"]]) {
    const tasks = roles.map((agent) => ({ agent, task: "Draw" }));
    const result = normalizePublicSubagentExecution({ tasks }, { structuredWorkflows: true });
    assert.ok(result.ok, result.error);
    assert.deepEqual(result.params.tasks, tasks);
  }
});
test("artist previews use the parent's mod but cannot deliver or bypass a read-only session", async (t) => {
  const { cwd, entry, preview, card } = await setup(t);
  const parentSession = join(cwd, "parent.jsonl");
  await writeFile(parentSession, JSON.stringify(entry));
  const child = {
    cwd,
    sessionManager: {
      getEntries: () => [],
      getHeader: () => ({ parentSession }),
    },
  };
  assert.equal(
    image(await preview({ out: ".preview/gem.png", view: "original" }, child))
      .width,
    4,
  );
  await assert.rejects(card({}, child));
  await assert.rejects(preview({ out: "../other/icon.png" }, child));
  const helper = { type: "custom", customType: "game-helper" };
  await writeFile(parentSession, "\n" + JSON.stringify(helper), { flag: "a" });
  await assert.rejects(preview({}, child), /NO_BOUND_MOD|HELPER_READ_ONLY/);
});
test("Code Mode receives the direct preview image and status for every view", async (t) => {
  const { preview, tools } = await setup(t);
  assert.ok(tools.preview_art.outputSchema);
  for (const view of ["original", "zoom", "inventory", "tile", "cube"]) {
    const result = await preview({ view });
    assert.deepEqual(result.structuredContent, {
      message: result.content[0].text,
      image: result.content[1],
    });
    assert.equal(result.structuredContent.image.type, "image");
    assert(image(result).width > 0);
  }
});
test("card errors identify the field and keep the existing card unchanged", async (t) => {
  const { cwd, dir, preview, card } = await setup(t);
  await preview({ out: file + ".png" });
  await card();
  const page = join(dir, "art-gem.modpage.html");
  const before = await readFile(page, "utf8");
  await symlink(cwd, join(dir, "link"), "junction");
  for (const [key, path] of [
    ["input", "../escape.png"],
    ["input", ".preview/gem.sprite"],
    ["top", "your_mods/other/a.png"],
    ["right", ".preview/link/b.png"],
    ["input", "missing.png"],
  ]) {
    await assert.rejects(
      card({ kind: "block", [key]: path }),
      new RegExp("ART_.*: " + key + ".*NEXT:", "s"),
    );
  }
  assert.equal(await readFile(page, "utf8"), before);
});
test("face selection, tile repetition and lighting variants", async (t) => {
  const { cwd, preview } = await setup(t);
  for (const shape of [
    "sphere",
    "cylinder_upright",
    "cylinder_side",
    "bevel",
  ]) {
    await writeFile(join(cwd, file + ".sprite"), grid.replace("bevel", shape));
    assert.equal(image(await preview({ view: "original" })).width, 4);
  }
  const sheet =
    "palette colors\nr = #FF0000\ng = #00FF00\nb = #0000FF\n" +
    ["r", "g", "b"]
      .map((key) => "sprite " + key + " 1x1\n" + key + "\nend")
      .join("\n");
  await writeFile(join(cwd, file + ".sprite"), sheet);
  await assert.rejects(preview(), /Select a sprite/);
  for (const sprite of ["r", "g", "b"])
    await preview({ sprite, out: file + sprite + ".png" });
  const cube = image(
    await preview({
      input: file + "r.png",
      top: file + "g.png",
      right: file + "b.png",
      view: "cube",
      scale: 8,
    }),
  );
  const sample = (x, y) => cube.rgba.readUInt32BE(4 * (x + cube.width * y));
  assert.equal(sample(8, 4), 0x00ff00ff);
  assert.equal(sample(4, 9), 0xeb0000ff);
  assert.equal(sample(11, 9), 0x0000b8ff);
  const tile = image(await preview({ sprite: "g", view: "tile", scale: 1 }));
  for (let i = 0; i < 9; i++)
    assert.equal(tile.rgba.readUInt32BE(i * 4), 0x00ff00ff);
});

test("preview and delivery share mod and workspace paths", async (t) => {
  const { dir, preview, card } = await setup(t);
  const input = ".preview/gem.sprite";
  const out = ".preview/gem.png";
  const local = await preview({ input, out, view: "zoom", scale: 12 });
  assert.equal(image(local).width, 48);
  assert.equal(decodePng(await readFile(join(dir, "gem.png"))).width, 4);
  const mixed = await preview({ input, out: file + ".png" });
  assert.deepEqual(image(mixed), image(await preview({ out })));
  const cube = await preview({
    input: out,
    top: "./your_mods/example/.preview/gem.png",
    right: ".preview\\gem.png",
    view: "cube",
  });
  assert.deepEqual(
    image(cube),
    image(await preview({ input: join(dir, "gem.png"), view: "cube" })),
  );
  await preview({ out: "src/main/resources/stone.png" });
  assert.deepEqual(
    image(await preview({ input: "src/main/resources/stone.png" })),
    image(mixed),
  );
  const block = {
    kind: "block",
    input: out,
    top: file + ".png",
    right: ".preview\\gem.png",
  };
  const first = await card(block);
  const page = join(dir, "art-gem.modpage.html");
  const original = await readFile(page, "utf8");
  assert(original.includes("your_mods/example/.preview/gem.png"));
  const other = await card({ ...block, input: file + ".png", top: out });
  assert.deepEqual(other.details, first.details);
  assert.equal(await readFile(page, "utf8"), original);
  assert.match(
    local.content[0].text,
    /your_mods\/example\/\.preview\/gem\.sprite/,
  );
  assert.match(
    local.content[0].text,
    /exported=your_mods\/example\/\.preview\/gem\.png/,
  );
});
test("preview errors identify the parameter and recovery without writing outside the mod", async (t) => {
  const { preview, dir, cwd } = await setup(t);
  await symlink(cwd, join(dir, "redirect"), "junction");
  await writeFile(join(dir, "invalid.png"), "not PNG");
  await mkdir(join(dir, "directory.png"));
  for (const [arg, value, reason] of [
    ["input", "missing.sprite", /your_mods\/example\/missing\.sprite/],
    ["input", ".preview/invalid.png", /PNG/],
    ["input", "../other/a.sprite", /bound mod/i],
    ["out", "./your_mods/other/other.png", /bound mod/i],
    ["out", "your_mods\\other\\a.png", /bound mod/i],
    ["out", ".preview/redirect/out.png", /link|junction/i],
    ["out", ".preview/directory.png", /file/i],
    ["out", ".preview/bad.jpg", /\.png/],
    ["top", "missing.png", /your_mods\/example\/missing\.png/],
    ["right", "other.jpg", /\.png/],
    ["input", "", /\.sprite/],
  ]) {
    await assert.rejects(preview({ [arg]: value, view: "cube" }), (e) => {
      assert.match(e.message, new RegExp(arg));
      assert.match(e.message, reason);
      assert.match(e.message, /NEXT:/);
      return true;
    });
  }
  await assert.rejects(
    preview({ input: ".preview/invalid.png", out: "target.png" }),
    /SPRITE_INPUT_REQUIRED.*out.*NEXT:/s,
  );
  assert.deepEqual(await readdir(join(cwd, "your_mods")), ["example"]);
  assert.deepEqual(await readdir(join(cwd, "your_mods/example")), [".preview"]);
});

function indexedPng({
  width = 1,
  depth = 4,
  type = 3,
  rows = [[0, 0]],
  palette = [20, 30, 40, 228, 124, 15],
  alpha,
  interlace = 0,
} = {}) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(rows.length, 4);
  header.set([depth, type, 0, 0, interlace], 8);
  function chunk(name, bytes) {
    const data = Buffer.concat([Buffer.from(name), Buffer.from(bytes)]);
    const length = Buffer.alloc(4);
    const crc = Buffer.alloc(4);
    length.writeUInt32BE(bytes.length);
    crc.writeUInt32BE(crc32(data));
    return Buffer.concat([length, data, crc]);
  }
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    ...(palette ? [chunk("PLTE", palette)] : []),
    ...(alpha ? [chunk("tRNS", alpha)] : []),
    chunk("IDAT", deflateSync(Buffer.from(rows.flat()))),
    chunk("IEND", []),
  ]);
}

test("grayscale, transparency keys and grayscale alpha preserve sample range", () => {
  for (const [depth, row, mid] of [
    [1, [0x40], 0],
    [2, [0x70], 85],
    [4, [0x8f], 136],
    [8, [101, 255], 101],
    [16, [0x80, 0, 255, 255], 128],
  ]) {
    const png = indexedPng({
      width: 2,
      depth,
      type: 0,
      rows: [[0, ...row]],
      palette: null,
      alpha: [0, 0],
    });
    assert.deepEqual(
      [...decodePng(png).rgba],
      [mid, mid, mid, mid === 0 ? 0 : 255, 255, 255, 255, 255],
    );
  }
  for (const [depth, row] of [
    [8, [90, 121]],
    [16, [90, 90, 121, 121]],
  ]) {
    const png = indexedPng({
      depth,
      type: 4,
      rows: [[0, ...row]],
      palette: null,
    });
    assert.deepEqual([...decodePng(png).rgba], [90, 90, 90, 121]);
  }
  assert.throws(
    () => decodePng(indexedPng({ type: 4, depth: 2, palette: null })),
    /bit depth/,
  );
});
test("indexed PNG rows restart on byte boundaries at all four bit depths", () => {
  const dark = [20, 30, 40, 160];
  const orange = [228, 124, 15, 255];
  for (const [depth, packed] of [
    [1, [0x48, 0xff]],
    [2, [0x10, 0x40, 0x7f]],
    [4, [0x01, 0, 0x10, 0, 0x1f]],
    [8, [0, 1, 0, 0, 1, 0, 0, 0, 1]],
  ]) {
    const decoded = decodePng(
      indexedPng({
        width: 9,
        depth,
        rows: [
          [0, ...packed],
          [0, ...packed],
        ],
        alpha: [160],
      }),
    );
    assert.equal(decoded.colorType, 3);
    const row = [dark, orange, dark, dark, orange, dark, dark, dark, orange];
    assert.deepEqual(decoded.rgba, Buffer.from([...row, ...row].flat()));
  }
  assert.deepEqual([...decodePng(indexedPng()).rgba], [20, 30, 40, 255]);
});

test("a trailing alpha of 10 stays translucent after a transparent palette entry", () => {
  const png = indexedPng({ width: 2, rows: [[0, 0x01]], alpha: [0, 10] });
  assert.deepEqual([...decodePng(png).rgba], [20, 30, 40, 0, 228, 124, 15, 10]);
});

test("preview and card use packed palette indices after Sub and Up filtering", async (t) => {
  const { preview, card, dir } = await setup(t);
  const png = indexedPng({
    width: 3,
    rows: [
      [1, 0x12, 0xee],
      [2, 0x0e, 0x10],
    ],
    palette: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    alpha: [0, 128],
  });
  await writeFile(join(dir, "gem.png"), png);
  const input = ".preview/gem.png";
  const result = await preview({ input, view: "original" });
  const a = [1, 2, 3, 0],
    b = [4, 5, 6, 128],
    c = [7, 8, 9, 255];
  assert.deepEqual(image(result).rgba, Buffer.from([b, c, a, c, a, b].flat()));
  assert.deepEqual(result.structuredContent.image, result.content[1]);
  await preview({ input, view: "cube", top: input, right: input });
  await card({ input });
  assert.deepEqual(await readFile(join(dir, "gem.png")), png);
});

test("invalid palette data and unsupported interlacing fail before delivery", async (t) => {
  const { preview, dir } = await setup(t);
  for (const [options, reason] of [
    [{ palette: null }, /palette/],
    [{ palette: [1, 2] }, /palette/],
    [{ depth: 1, palette: Array(9).fill(0) }, /palette/],
    [{ alpha: [1, 2, 3] }, /transparency table/],
    [{ rows: [[0, 0x20]] }, /undefined palette entry/],
    [{ depth: 3 }, /bit depth/],
    [{ interlace: 1 }, /interlaced/],
  ]) {
    const png = indexedPng(options);
    assert.throws(() => decodePng(png), reason);
    await writeFile(join(dir, "gem.png"), png);
    await assert.rejects(
      preview({ input: ".preview/gem.png" }),
      /ART_PNG: input.*NEXT:.*indexed/s,
    );
  }
});
