import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  Structure,
  NbtString,
  NbtFile,
  NbtIntArray,
} from "../vendor/structure/lodestone.mjs";

const reader = fileURLToPath(
  new URL("../tools/structure/read.mjs", import.meta.url),
);

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "framing-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const site = new Structure([32, 20, 32]);
  const building = new Structure([13, 9, 8]);
  for (let z = 1; z <= 2; z++)
    for (let x = 1; x <= 9; x++)
      building.addBlock([x, 5, z], "minecraft:oak_planks");
  for (let y = 0; y < 5; y++) {
    building.addBlock([1, y, 1], "minecraft:oak_log");
    site.addBlock([15, y + 2, 10], "minecraft:water");
  }
  building.addBlock([12, 8, 7], "minecraft:air");
  const terrain = join(dir, "site.nbt"),
    file = join(dir, "part.nbt");
  writeFileSync(file, building.writeNbt({ dataVersion: 3955 }));
  function read(opts = {}) {
    const root = site.toNbt({ dataVersion: 3955 });
    root.set(
      "pi_site",
      new NbtString(JSON.stringify({ origin: [-30, 60, 80] })),
    );
    root.set("pi_block_entities", new NbtIntArray([]));
    writeFileSync(terrain, new NbtFile("", root, "gzip").write());
    const args = {
      terrain,
      at: [-21, 62, 89],
      rotation: 90,
      preview: true,
      ...opts,
    };
    const result = JSON.parse(
      execFileSync(process.execPath, [reader, file, JSON.stringify(args)]),
    );
    assert.ok(result.base64, result.error);
    return result.framing;
  }
  return { site, read };
}

test("site previews center the rotated deck without its empty margins and underwater piles", (t) => {
  const { read } = fixture(t);
  const view = read();
  assert.deepEqual(view?.target, [15, 7.5, 14.5]);
  assert.ok(view.camera[1] > view.target[1]);
  assert.ok(Math.hypot(...view.camera.map((n, i) => n - view.target[i])) < 15);
  assert.equal(read({ view: "overview" }), undefined);
  assert.equal(read({ preview: false }), undefined);
  assert.equal(read({ at: [50, 63, 99] }), undefined);
});

test("automatic framing looks around foliage and keeps the full deck in view", (t) => {
  const { read, site } = fixture(t);
  const { camera, target } = read();
  const [x, y, z] = camera.map((n, i) => Math.floor((n + target[i]) / 2));
  for (let dx = -1; dx <= 1; dx++)
    for (let dz = -1; dz <= 1; dz++)
      site.addBlock([x + dx, y, z + dz], "minecraft:birch_leaves");
  // Foliage replaced by one end of the deck is no longer an obstruction.
  for (let x = 14; x < 16; x++)
    site.addBlock([x, 7, 18], "minecraft:birch_leaves");
  const next = read();
  assert.deepEqual(next.target, target);
  assert.notDeepEqual(next.camera, camera);
});

test("a clear manual view is kept, while a buried or screened camera is redirected", (t) => {
  const { read, site } = fixture(t);
  const target = [15, 7.5, 14.5],
    camera = [15, 10.5, 24.5];
  assert.deepEqual(read({ camera, target }), {
    camera,
    target,
    adjusted: false,
  });
  site.addBlock([15, 9, 20], "minecraft:birch_leaves");
  for (const block of [false, true]) {
    if (block) site.addBlock([15, 10, 24], "minecraft:dirt");
    const frame = read({ camera, target });
    assert.equal(frame.adjusted, true);
    assert.deepEqual(frame.target, target);
    assert.notDeepEqual(frame.camera, camera);
    for (let i = 0; i <= 100; i++) {
      const pos = target.map((n, j) =>
        Math.floor(n + (i / 100) * (frame.camera[j] - n)),
      );
      assert.equal(site.getBlock(pos), null);
    }
  }
});
