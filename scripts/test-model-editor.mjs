import { strict as assert } from "node:assert";
import { test } from "node:test";
import { resolve, scene, renderView, modelTextures } from "../vendor/minecraft-model/render.js";
import { readFileSync } from "node:fs";

test("model editor matches the player model in a writable project", () => {
  const manifest = JSON.parse(
    readFileSync(new URL("../editors/minecraft_model/.editor.tool.json", import.meta.url)),
  );
  assert.equal(manifest.mode, "edit");
  assert.equal(manifest.readScope, "mod");
  assert.ok(manifest.match.includes("your_mods/*/src/main/resources/assets/*/models/**.json"));
});

test("shared renderer resolves local parents, inherits texture slots and shows distinct views", () => {
  const child = { parent: "woods:block/table", textures: { plank: "woods:block/spruce" } };
  const parent = {
    elements: [
      {
        from: [3, 4, 6],
        to: [13, 12, 10],
        shade: false,
        faces: { up: { texture: "#plank" }, down: { texture: "#legs" } },
      },
    ],
    textures: { plank: "woods:block/oak", legs: "woods:block/legs" },
  };
  const resolved = resolve(child, (p) => (p === "assets/woods/models/block/table.json" ? parent : undefined));
  assert.deepEqual(modelTextures(resolved), ["woods:block/spruce", "woods:block/legs"]);
  const pixel = (color) => ({ w: 1, h: 1, p: Uint8Array.from(color) });
  const geometry = scene(resolved, {
    "woods:block/spruce": pixel([180, 129, 66, 255]),
    "woods:block/legs": pixel([91, 20, 13, 255]),
  });
  const center = (768 * 384 + 384) * 4;
  assert.deepEqual([...renderView(geometry, "bottom").slice(center, center + 4)], [91, 20, 13, 255]);
  assert.deepEqual([...renderView(geometry, "top").slice(center, center + 4)], [180, 129, 66, 255]);
  assert.equal(renderView(geometry).length, 768 * 768 * 4);
  assert.deepEqual([...scene(resolved, {}).missing], modelTextures(resolved));
  assert.throws(() => resolve(child), /parent|elements/);
});
