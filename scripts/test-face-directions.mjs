import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { parseModel } from "../tools/entity-model/bbmodel.ts";
import { decodePng } from "../.pi/lib/png.ts";

test("the six rendered faces mark the first pixel and share colors along adjacent edges", (t) => {
  const dir = fs.mkdtempSync(join(tmpdir(), "face directions "));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const src = resolve(import.meta.dirname, "../reference/face-directions");
  execFileSync(process.execPath, [join(src, "build.mjs"), dir]);
  const model = parseModel(
    JSON.parse(fs.readFileSync(join(dir, "faces.bbmodel"), "utf8")),
  );
  assert.deepEqual(model.warnings, []);
  const sheet = decodePng(fs.readFileSync(join(dir, "faces.png")));
  assert.deepEqual(sheet, decodePng(fs.readFileSync(join(src, "faces.png"))));

  // Read the actual views. Each side has different lighting, so compare hue.
  const tile = sheet.width / 3;
  assert.equal(tile, sheet.height / 2);
  assert.ok(tile >= 256);
  const offsets = [
    [-0.37, 0],
    [0.37, 0],
    [0, -0.37],
    [0, 0.37],
  ];
  const adjacent = [
    [2, 3, 4, 5], // front
    [3, 2, 4, 5], // back
    [1, 0, 4, 5], // left
    [0, 1, 4, 5], // right
    [2, 3, 1, 0], // top
    [2, 3, 0, 1], // bottom
  ];
  function hue(i, x, y) {
    const col = Math.floor(((i % 3) + 0.5 + x) * tile);
    const row = Math.floor((Math.floor(i / 3) + 0.5 + y) * tile + 8);
    const at = 4 * (row * sheet.width + col);
    const rgb = [...sheet.rgba.subarray(at, at + 3)];
    return rgb.map((c) => Math.round((c / Math.max(...rgb)) * 10));
  }
  const colors = adjacent.map((_, i) => hue(i, 0.2, 0.2));
  assert.equal(new Set(colors.map(String)).size, 6);
  adjacent.forEach((neighbors, i) => {
    assert.deepEqual(hue(i, -0.37, -0.37), [10, 10, 10]);
    neighbors.forEach((neighbor, side) => {
      const edge = hue(i, ...offsets[side]);
      assert.ok(
        edge.every((v, c) => Math.abs(v - colors[neighbor][c]) <= 1),
        "Face " + i + " must point to face " + neighbor + " along edge " + side,
      );
    });
  });
});
