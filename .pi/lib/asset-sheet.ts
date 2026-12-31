import { encodePng, type PngImage } from "./png.ts";
import { previewUnit } from "./art-views.ts";
import { scaleImage } from "./png-sprite-grid.ts";
import type { vanillaAssets } from "./asset-index.ts";
import { staticModelPixels, staticTexture } from "./model-preview.ts";

type Catalog = ReturnType<typeof vanillaAssets>;

export function renderable(model: ReturnType<Catalog["model"]>) {
  // Keep vanilla's reversed inner faces. The editable cuboid format disallows them.
  return {
    elements: model.geometry,
    chain: model.chain,
    layers: [],
    textures: model.textures,
  };
}

export function searchSheet(
  catalog: Catalog,
  items: { key: string }[],
  models: boolean,
) {
  return comparison(
    items.length,
    (i) => {
      const { key } = items[i];
      if (!models) {
        const {
          w: width,
          h: height,
          p: rgba,
        } = staticTexture(catalog.bytes(key), catalog.metadata(key));
        return { width, height, rgba };
      }
      const model = catalog.model(key);
      const focus = new Set(model.geometry.map((_, i) => i));
      return staticModelPixels(
        renderable(model),
        catalog.resource,
        new Set(),
        "perspective",
        focus,
      );
    },
    models ? "models" : "textures",
  );
}

// Compact 3 x 5 numerals keep comparisons independent of fonts and native libraries.
const digits = [
  "75557",
  "26227",
  "71747",
  "71717",
  "55711",
  "74717",
  "74757",
  "71111",
  "75757",
  "75717",
];

export function drawNumber(
  image: PngImage,
  n: number,
  left: number,
  top: number,
  scale: number,
  color: number,
) {
  for (const [i, digit] of [...String(n)].entries()) {
    for (let y = 0; y < 5 * scale; y++) {
      const row = Number(digits[Number(digit)][Math.floor(y / scale)]);
      for (let x = 0; x < 3 * scale; x++) {
        if (row & (4 >> Math.floor(x / scale))) {
          image.rgba.writeUInt32BE(
            color,
            4 * ((top + y) * image.width + left + i * 4 * scale + x),
          );
        }
      }
    }
  }
}

// Keep only thumbnails while sizing the sheet. Enlarge by whole source pixels.
function thumbnail(src: PngImage, target: number): PngImage {
  const scale = target / Math.max(src.width, src.height);
  if (scale >= 1) return scaleImage(src, Math.ceil(scale));
  const width = Math.max(1, Math.round(src.width * scale));
  const height = Math.max(1, Math.round(src.height * scale));
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    const row = Math.floor((y * src.height) / height) * src.width;
    for (let x = 0; x < width; x++) {
      const at = row + Math.floor((x * src.width) / width);
      rgba.writeUInt32BE(src.rgba.readUInt32BE(at * 4), (y * width + x) * 4);
    }
  }
  return { width, height, rgba };
}

export function comparison(
  count: number,
  read: (i: number) => PngImage,
  search?: "textures" | "models",
) {
  const models = search === "models";
  const columns =
      search && count > 3 ? Math.ceil(Math.sqrt(count)) : Math.min(4, count),
    region = models ? 2 * previewUnit : previewUnit,
    tiles = Array.from({ length: count }, (_, i) => thumbnail(read(i), region)),
    size = Math.max(
      region + 32,
      ...tiles.map((t) => Math.max(t.width, t.height) + 16),
    ),
    width = columns * size,
    height = Math.ceil(count / columns) * size;
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < count; i++) {
    const ox = (i % columns) * size,
      oy = Math.floor(i / columns) * size;
    const src = tiles[i];
    const { width: w, height: h } = src;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const dst = ((oy + y) * width + ox + x) * 4;
        const bg =
          y < 16 ? 26 : models ? 239 : ((x >> 3) + (y >> 3)) % 2 ? 61 : 78;
        const dx = x - Math.floor((size - w) / 2),
          dy = y - 16 - Math.floor((size - 16 - h) / 2);
        const at = 4 * (dy * w + dx);
        const a = dx >= 0 && dy >= 0 && dx < w && dy < h ? src.rgba[at + 3] : 0;
        for (let c = 0; c < 3; c++)
          rgba[dst + c] = a
            ? Math.round((src.rgba[at + c] * a + bg * (255 - a)) / 255)
            : bg;
        rgba[dst + 3] = 255;
      }
    drawNumber({ width, height, rgba }, i + 1, ox + 5, oy + 3, 2, 0xffffffff);
  }
  return {
    type: "image" as const,
    mimeType: "image/png" as const,
    data: encodePng({ width, height, rgba }).toString("base64"),
  };
}
