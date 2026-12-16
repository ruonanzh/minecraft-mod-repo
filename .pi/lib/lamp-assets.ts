import assert from "node:assert/strict";
import { decodePng, encodePng } from "./art-png.ts";
import type { openZip } from "./zip.ts";

export const panePath = "assets/pi_lamp/textures/block/honey.png";

export function tintPane(png: Buffer) {
  const image = decodePng(png);
  const p = image.rgba;
  for (let i = 0; i < p.length; i += 4) {
    const y = Math.round(0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]);
    p[i] = Math.round(0.65 * y);
    p[i + 1] = Math.round(0.92 * y);
    p[i + 2] = Math.min(255, Math.round(1.23 * y));
  }
  return encodePng(image);
}

// This pilot has two leaf models and one inherited item model. The only
// external parent in this graph is the vanilla block transform.
export function checkLampAssets(zip: ReturnType<typeof openZip>, mod: string) {
  if (mod !== "pi_lamp") return;
  const read = (path: string) =>
    JSON.parse(zip.read("assets/pi_lamp/" + path + ".json").toString());
  const variants = read("blockstates/waystation_lamp").variants;
  const off = "pi_lamp:block/lamp_off",
    on = "pi_lamp:block/lamp_on";
  assert.deepEqual(
    variants,
    { "lit=false": { model: off }, "lit=true": { model: on } },
    "LAMP_STATES",
  );
  assert.deepEqual(
    read("models/item/waystation_lamp"),
    { parent: off },
    "LAMP_HELD",
  );
  const checked = new Set<string>();
  for (const id of [off, on]) {
    const model = read("models/" + id.split(":")[1]);
    assert.equal(model.parent, "minecraft:block/block", "LAMP_PARENT");
    assert.equal(
      model.textures.pane,
      id === off ? "pi_lamp:block/slate" : "pi_lamp:block/honey",
      "LAMP_PANE",
    );
    const used = new Set(["particle"]);
    for (const element of model.elements) {
      for (const face of Object.values(element.faces) as {
        texture: string;
      }[]) {
        assert(/^#[a-z0-9_]+$/.test(face.texture), "LAMP_FACE");
        used.add(face.texture.slice(1));
      }
    }
    assert(used.has("pane"), "LAMP_FACE");
    for (const slot of used) {
      const texture = model.textures[slot];
      assert(/^pi_lamp:block\/[a-z0-9_]+$/.test(texture), "LAMP_SLOT");
      assert(
        slot === "pane" || texture !== "pi_lamp:block/honey",
        "LAMP_PANE_SHARED",
      );
      if (checked.has(texture)) continue;
      const bytes = zip.read(
        "assets/pi_lamp/textures/" + texture.split(":")[1] + ".png",
      );
      assert(
        bytes.readUInt32BE(16) === 16 && bytes.readUInt32BE(20) === 16,
        "LAMP_SIZE",
      );
      const { rgba } = decodePng(bytes);
      for (let i = 3; i < rgba.length; i += 4)
        assert.equal(rgba[i], 255, "LAMP_ALPHA");
      checked.add(texture);
    }
  }
}
