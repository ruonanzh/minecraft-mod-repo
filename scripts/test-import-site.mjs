import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  NbtChunk,
  NbtFile,
  NbtIntArray,
  NbtLongArray,
  NbtRegion,
  NbtString,
  NbtTag,
  Structure,
} from "../vendor/structure/lodestone.mjs";
import {
  inspectSite,
  readSiteCard,
  verifySite,
} from "../tools/structure/import-site.mjs";

function card({
  controls,
  at = [1, 65, 1],
  world,
  markers = [],
  customize,
  stair = false,
} = {}) {
  const info = {
    world: "instance/Oak & Ash",
    dimension: "overworld",
    origin: [0, 64, 0],
  };
  const ground = new Structure([32, 3, 16]);
  ground.addBlock([4, 0, 3], "stone");
  if (stair) ground.addBlock([3, 0, 2], "spruce_stairs", { facing: "north" });
  const root = ground.toNbt({ dataVersion: 3955 });
  root.set("pi_site", new NbtString(JSON.stringify(info)));
  root.set("pi_block_entities", new NbtIntArray(markers));
  const terrain = Buffer.from(new NbtFile("", root, "gzip").write()).toString(
    "base64",
  );
  const model = new Structure([3, 1, 2]);
  model.addBlock([0, 0, 1], "spruce_stairs", { facing: "north" });
  model.addBlock([1, 0, 0], "air");
  model.addBlock([2, 0, 1], "structure_void");
  const template = model.toNbt({ dataVersion: 3955 });
  customize?.(template);
  const nbt = Buffer.from(new NbtFile("", template, "gzip").write()).toString(
    "base64",
  );
  const site = JSON.stringify({
    ...info,
    world: world ?? info.world,
    at,
    rotation: 0,
    terrain,
  })
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;");
  const feedback = controls
    ? '<script type="application/json" id="pi-page-feedback">' +
      JSON.stringify({ version: 1, controls }) +
      "</script>"
    : "";
  return (
    '<section class="mc-scene" data-mc-structure="' +
    nbt +
    '" data-site="' +
    site +
    '"></section>' +
    feedback
  );
}

const controls = { siteX: "3", siteY: "64", siteZ: "2", siteRotation: "90" };

async function region(t) {
  const dir = await mkdtemp(join(tmpdir(), "import site "));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function writeRegion(dir, cells, marker = "") {
  const file = NbtFile.create({ compression: "zlib" });
  const palette = [
    '{Name:"minecraft:air"}',
    '{Name:"minecraft:stone"}',
    '{Name:"minecraft:spruce_stairs",Properties:{facing:"east"}}',
    '{Name:"minecraft:spruce_stairs",Properties:{facing:"north"}}',
  ];
  file.root = NbtTag.fromString(
    '{DataVersion:3955,xPos:0,zPos:0,Status:"minecraft:full",sections:[{Y:4b,block_states:{palette:[' +
      palette.join(",") +
      "]}}],block_entities:[" +
      marker +
      "]}",
  );
  const words = Array(256).fill(0n);
  for (const [x, z, state] of cells) words[z] |= BigInt(state) << BigInt(x * 4);
  file.root
    .getList("sections")
    .getCompound(0)
    .getCompound("block_states")
    .set("data", new NbtLongArray(words));
  const bytes = new NbtRegion([NbtChunk.create(0, 0, file)]).write();
  await writeFile(join(dir, "r.0.0.mca"), bytes);
}

test("the saved site overrides the preview without changing its original model", () => {
  const initial = readSiteCard(card());
  assert.equal(initial.world, "instance/Oak & Ash");
  assert.equal(initial.dimension, "overworld");
  assert.deepEqual(initial.at, [1, 65, 1]);
  assert.equal(initial.rotation, 0);
  const moved = readSiteCard(card({ controls }));
  assert.deepEqual(moved.at, [3, 64, 2]);
  assert.equal(moved.rotation, 90);
  assert(Buffer.isBuffer(moved.nbt));
  assert.deepEqual(moved.nbt, initial.nbt);
  const turned = readSiteCard(
    card({ controls: { ...controls, siteRotation: "180" } }),
  );
  assert.equal(turned.rotation, 180);
});

test("invalid saved values and mismatched source metadata cannot fall back to defaults", () => {
  for (const html of [
    "<section></section>",
    card({ world: "launcher/Oak & Ash" }),
    card({ controls: { siteX: "" } }),
    card({ controls: { siteY: "0.25" } }),
    card({ controls: { siteRotation: "45" } }),
    card({ controls }).replace('"version":1', "bad json"),
    card({ controls }).replace("</script>", ""),
    card({ controls: "invalid" }),
  ])
    assert.throws(() => readSiteCard(html), /SITE_CARD:/);
});

test("incompatible template data cannot silently change the imported design", () => {
  for (const customize of [
    (root) => root.set("palettes", NbtTag.fromString("[[]]")),
    (root) => root.set("entities", NbtTag.fromString("[{}]")),
    (root) =>
      root
        .getList("palette")
        .getCompound(0)
        .set("Name", new NbtString("modded:ore")),
  ])
    assert.throws(() => readSiteCard(card({ customize })), /SITE_CARD:/);
});

test("only changed write targets matter, including air, states and block entities", async (t) => {
  const dir = await region(t);
  const site = readSiteCard(card({ controls }));
  // Rotated footprint: stairs at 3,2, explicit air at 4,3, void at 3,4.
  await writeRegion(dir, [
    [4, 3, 1],
    [3, 4, 1],
    [4, 2, 1],
  ]);
  const { stats } = await inspectSite(site, dir);
  assert.equal(stats.placed, 2);
  assert.equal(stats.cleared, 1);
  assert.equal(stats.filled, 1);
  assert.deepEqual(stats.size, [2, 1, 3]);
  await writeRegion(dir, []);
  await assert.rejects(inspectSite(site, dir), /SITE_CHANGED:.*4,64,3/);
  await writeRegion(dir, [[4, 3, 1]], "{x:4,y:64,z:3}");
  await assert.rejects(inspectSite(site, dir), /SITE_CHANGED:/);
  const unchangedMarker = readSiteCard(card({ controls, markers: [4, 0, 3] }));
  assert.equal((await inspectSite(unchangedMarker, dir)).stats.containers, 1);
  await writeRegion(dir, [
    [4, 3, 1],
    [3, 2, 1],
  ]);
  await assert.rejects(inspectSite(site, dir), /SITE_CHANGED:.*3,64,2/);
});

test("unavailable chunks and out-of-snapshot blocks cannot pass as air", async (t) => {
  const dir = await region(t);
  const site = readSiteCard(card());
  await assert.rejects(inspectSite(site, dir), /SITE_CHANGED:/);
  await assert.rejects(verifySite(site, dir), /PLACEMENT_MISMATCH:/);
  await writeRegion(dir, []);
  const outside = readSiteCard(card({ at: [1, 67, 1] }));
  await assert.rejects(inspectSite(outside, dir), /SITE_CHANGED:/);
  const padding = readSiteCard(card({ at: [14, 65, 1] }));
  assert.equal((await inspectSite(padding, dir)).stats.placed, 2);
});

test("the same block facing a different direction means the site changed", async (t) => {
  const dir = await region(t);
  const site = readSiteCard(card({ controls, stair: true }));
  await writeRegion(dir, [
    [3, 2, 3],
    [4, 3, 1],
  ]);
  assert.equal((await inspectSite(site, dir)).stats.replaced, 2);
  await writeRegion(dir, [
    [3, 2, 2],
    [4, 3, 1],
  ]);
  await assert.rejects(inspectSite(site, dir), /SITE_CHANGED:.*3,64,2/);
});

test("readback checks rotated IDs and cleared blocks, and reports changed states", async (t) => {
  const dir = await region(t);
  const site = readSiteCard(card({ controls }));
  await writeRegion(dir, [
    [3, 2, 2],
    [3, 4, 1],
  ]);
  const exact = await verifySite(site, dir);
  assert.equal(exact.total, 2);
  assert.equal(exact.stateDifferences, 0);
  await writeRegion(dir, [[3, 2, 3]]);
  const changed = await verifySite(site, dir);
  assert.equal(changed.stateDifferences, 1);
  assert.deepEqual(changed.firstDifference, [3, 64, 2]);
  await writeRegion(dir, [
    [3, 2, 2],
    [4, 3, 1],
  ]);
  await assert.rejects(verifySite(site, dir), /PLACEMENT_MISMATCH:.*4,64,3/);
});
