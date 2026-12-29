import { MAX_IMAGE_PIXELS, type PngImage } from "./png.ts";
import { scaleImage } from "./png-sprite-grid.ts";

export type View = "original" | "zoom" | "tile" | "inventory" | "cube";
export type Faces = { top?: PngImage; right?: PngImage };

export const previewUnit = 256;

// Keep the player's Art Card layout separate from agent inspection sizes.
export function agentArtView(
  image: PngImage,
  view: View,
  scale?: number,
  faces: Faces = {},
) {
  if (scale === undefined && view !== "original") {
    const target = view === "zoom" ? 2 * previewUnit : previewUnit;
    const side = view === "inventory" ? 16 : Math.max(image.width, image.height);
    scale = Math.ceil(target / side);
  }
  return artView(image, view, scale, faces);
}

function raster(
  width: number,
  height: number,
  sample: (x: number, y: number) => number,
): PngImage {
  if (width * height > MAX_IMAGE_PIXELS) throw Error("ART_VIEW_SIZE");
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      rgba.writeUInt32BE(sample(x, y), (y * width + x) * 4);
  return { width, height, rgba };
}

function pixel(image: PngImage, x: number, y: number) {
  return image.rgba.readUInt32BE((y * image.width + x) * 4);
}

// Project the three faces with the same angles as the pixel lab preview.
function cube(front: PngImage, faces: Faces, side: number) {
  return raster(2 * side, 2 * side, (x, y) => {
    const dx = (x + 0.5) / side - 1;
    const dy = (y + 0.5) / side;
    const edge = 1 - Math.abs(dx) / 2;
    let face: PngImage, u: number, v: number, light: number;
    if (dy < edge) {
      face = faces.top ?? front;
      u = dy + dx / 2;
      v = dy - dx / 2;
      light = 1;
    } else {
      face = dx < 0 ? front : (faces.right ?? front);
      u = dx < 0 ? dx + 1 : dx;
      v = dy - edge;
      light = dx < 0 ? 0.92 : 0.72;
    }
    if (u < 0 || v < 0 || u >= 1 || v >= 1) return 0;
    const at =
      4 *
      (Math.floor(v * face.height) * face.width + Math.floor(u * face.width));
    const tone = (c: number) => Math.round(face.rgba[at + c] * light);
    return (
      tone(0) * 0x1000000 + tone(1) * 65536 + tone(2) * 256 + face.rgba[at + 3]
    );
  });
}

export function artView(
  image: PngImage,
  view: View,
  scale?: number,
  faces: Faces = {},
) {
  const { width, height } = image;
  if (view === "original") return image;
  const size = Math.max(width, height);
  const factor =
    scale ??
    Math.max(
      1,
      Math.floor((view === "tile" ? 80 : view === "cube" ? 112 : 192) / size),
    );
  if (!Number.isSafeInteger(factor) || factor < 1) throw Error("ART_SCALE");
  if (view === "cube") return cube(image, faces, size * factor);
  if (view === "tile")
    return raster(width * factor * 3, height * factor * 3, (x, y) =>
      pixel(
        image,
        Math.floor(x / factor) % width,
        Math.floor(y / factor) % height,
      ),
    );
  if (view === "inventory") {
    const slot = raster(54, 18, (x, y) => {
      const col = x % 18;
      if (col === 0 || y === 0) return 0x383838ff;
      if (col === 17 || y === 17) return 0xffffffff;
      if (x < 18 || x >= 36) return 0x8b8b8bff;
      const src = pixel(
        image,
        Math.floor(((col - 1) * width) / 16),
        Math.floor(((y - 1) * height) / 16),
      );
      const a = (src & 255) / 255;
      const mix = (shift: number) =>
        Math.round(((src >>> shift) & 255) * a + 139 * (1 - a));
      return mix(24) * 0x1000000 + mix(16) * 65536 + mix(8) * 256 + 255;
    });
    const zoom = scale ?? 5;
    if (slot.width * slot.height * zoom ** 2 > MAX_IMAGE_PIXELS)
      throw Error("ART_VIEW_SIZE");
    return scaleImage(slot, zoom);
  }
  if (width * height * factor ** 2 > MAX_IMAGE_PIXELS)
    throw Error("ART_VIEW_SIZE");
  return scaleImage(image, factor);
}
