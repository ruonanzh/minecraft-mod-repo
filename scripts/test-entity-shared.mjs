import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseModel } from "../tools/entity-model/bbmodel.ts";
import { readModel, samplePose, entityMesh } from "../tools/entity-model/pose.ts";

const duck = JSON.parse(
  readFileSync(new URL("../reference/pond_duck/art/duck.bbmodel", import.meta.url), "utf8"),
);

test("the viewer reads the same skeleton and clips as the exporter while leaving PNG decoding to the browser", () => {
  const model = readModel(duck);
  const exported = parseModel(duck);
  assert.equal(model.texture, "data:image/png;base64," + exported.texture.toString("base64"));
  assert.deepEqual({ ...model, texture: exported.texture }, exported);
  assert.throws(() => readModel({ ...duck, textures: [{ source: "file:///skin.png" }] }), /embedded PNG/);
});

test("posed quads identify the selected bone and retain the editor's winding and UV origin", () => {
  const model = readModel(duck);
  const clip = model.clips.find((c) => c.name === "walk");
  const texture = { w: 1, h: 1, p: Uint8Array.from([1, 2, 3, 255]) };
  const pose = samplePose(model, clip, clip.length / 4);
  const mesh = entityMesh(pose, texture);
  assert.notDeepEqual(mesh.positions, entityMesh(samplePose(model), texture).positions);
  assert.equal(mesh.quads.length, pose.length * 6);
  for (const [i, quad] of mesh.quads.entries()) {
    const [name, , vertices] = pose[quad.elementIndex];
    assert.equal(quad.face, name);
    assert.equal(quad.tex, texture);
    for (const [j, k] of [0, 3, 2, 1].entries()) {
      const [x, y, z, u, v] = vertices[(i % 6) * 4 + k];
      const point = 4 * i + j;
      assert.deepEqual(mesh.positions.slice(point * 3, point * 3 + 3), [8 - x, 24 - y, 8 + z]);
      assert.deepEqual(mesh.uvs.slice(point * 2, point * 2 + 2), [u, 1 - v]);
    }
  }
});
