import assert from "node:assert/strict";
import test from "node:test";
import { decodePng } from "../.pi/lib/png.ts";
import { capture, findBrowser, registerPreviewCleanup } from "../.pi/lib/structure-preview.ts";
import { Structure } from "../vendor/structure/lodestone.mjs";

test("vertical structure views show the correct face on either side of the target", async (t) => {
  const handlers = {};
  const ctx = { sessionManager: {} };
  registerPreviewCleanup({ on: (name, fn) => { handlers[name] = fn; } });
  t.after(() => handlers.session_shutdown({}, ctx));
  const scene = new Structure([1, 2, 1]);
  scene.addBlock([0, 1, 0], "minecraft:red_concrete");
  scene.addBlock([0, 0, 0], "minecraft:blue_concrete");
  const data = Buffer.from(scene.writeNbt({ dataVersion: 3955 })).toString("base64");
  const target = [0.5, 1, 0.5];
  for (const [view, camera, channel] of [
    ["above", [0.5, 5, 0.5], 0],
    ["below", [0.5, -3, 0.5], 2],
    ["oblique", [0.5, 4, 3.5], 0],
  ]) {
    await t.test(view, async () => {
      const { png } = await capture(ctx, findBrowser(), data, { camera, target });
      const { width, height, rgba } = decodePng(png);
      const center = (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4;
      const rgb = [...rgba.subarray(center, center + 3)];
      assert.ok(rgb[channel] > 2 * rgb[2 - channel], `Unexpected center color ${rgb}`);
    });
  }
});
