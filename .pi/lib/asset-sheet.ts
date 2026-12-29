import { encodePng, type PngImage } from "./png.ts";
import { previewUnit } from "./art-views.ts";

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
export function comparison(
  count: number,
  read: (i: number) => PngImage,
  search?: "textures" | "models",
) {
  const models = search === "models";
  const columns =
      search && count > 3 ? Math.ceil(Math.sqrt(count)) : Math.min(4, count),
    region = models ? 2 * previewUnit : previewUnit,
    size = region + 32,
    width = columns * size,
    height = Math.ceil(count / columns) * size;
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < count; i++) {
    const ox = (i % columns) * size,
      oy = Math.floor(i / columns) * size;
    const src = read(i);
    const scale = region / Math.max(src.width, src.height);
    const w = Math.max(1, Math.round(src.width * scale)),
      h = Math.max(1, Math.round(src.height * scale));
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const dst = ((oy + y) * width + ox + x) * 4;
        const bg =
          y < 16 ? 26 : models ? 239 : ((x >> 3) + (y >> 3)) % 2 ? 61 : 78;
        const dx = x - Math.floor((size - w) / 2),
          dy = y - 16 - Math.floor((size - 16 - h) / 2);
        const at =
          4 *
          (Math.floor((dy * src.height) / h) * src.width +
            Math.floor((dx * src.width) / w));
        const a = dx >= 0 && dy >= 0 && dx < w && dy < h ? src.rgba[at + 3] : 0;
        for (let c = 0; c < 3; c++)
          rgba[dst + c] = a
            ? Math.round((src.rgba[at + c] * a + bg * (255 - a)) / 255)
            : bg;
        rgba[dst + 3] = 255;
      }
    for (const [j, digit] of [...String(i + 1)].entries()) {
      for (let y = 0; y < 10; y++)
        for (let x = 0; x < 6; x++) {
          if (Number(digits[Number(digit)][y >> 1]) & (4 >> (x >> 1)))
            rgba.writeUInt32BE(
              0xffffffff,
              4 * ((oy + 3 + y) * width + ox + 5 + j * 8 + x),
            );
        }
    }
  }
  return {
    type: "image" as const,
    mimeType: "image/png" as const,
    data: encodePng({ width, height, rgba }).toString("base64"),
  };
}
