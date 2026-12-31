import { drawNumber } from "./asset-sheet.ts";
import { previewUnit } from "./art-views.ts";
import { entityPixels, uvBounds, type entityParts } from "./entity-geometry.ts";
import type { EntityLayers } from "./entity-layers.ts";
import { decodePng, encodePng, type PngImage } from "./png.ts";

type Parts = ReturnType<typeof entityParts>;
type Face = Parts[number]["faces"][number];
const ink = 0x162233ff;

// Spread consecutive regions over the color wheel. A number disambiguates similar hues.
function color(id: number) {
  const channel = (offset: number) =>
    Math.round(162 + 74 * Math.cos(id * 2.4 + offset));
  return Buffer.from([channel(0), channel(-2.094), channel(2.094), 255]);
}

function label(
  image: PngImage,
  id: number,
  cx: number,
  cy: number,
  w: number,
  h: number,
) {
  const units = String(id).length * 4 - 1;
  const scale = Math.min(
    4,
    Math.floor((w - 2) / units),
    Math.floor((h - 2) / 5),
  );
  if (scale < 1) return;
  drawNumber(
    image,
    id,
    Math.floor(cx - (units * scale) / 2),
    Math.floor(cy - (5 * scale) / 2),
    scale,
    ink,
  );
}

function textureGuide(source: PngImage, faces: Face[], colors: Buffer[]) {
  const scale = Math.max(
    1,
    Math.ceil((4 * previewUnit) / Math.max(source.width, source.height)),
  );
  const width = source.width * scale,
    height = source.height * scale;
  const rgba = Buffer.alloc(width * height * 4);
  const image = { width, height, rgba };
  const seen = new Set<number>();
  for (const { region, uv } of faces) {
    if (seen.has(region)) continue;
    seen.add(region);
    const [l, t, r, b] = uvBounds(uv).map((v, i) =>
      Math.max(0, Math.min(i % 2 ? height : width, Math.round(v * scale))),
    );
    if (r <= l || b <= t) continue;
    const paint = colors[region];
    for (let y = t; y < b; y++) {
      for (let x = l; x < r; x++) {
        const at = 4 * (y * width + x);
        const src =
          4 * (Math.floor(y / scale) * source.width + Math.floor(x / scale));
        const edge = x === l || y === t || x === r - 1 || y === b - 1;
        const a = source.rgba[src + 3] / 255;
        for (let c = 0; c < 3; c++) {
          const detail = 1 - (a * (255 - source.rgba[src + c])) / 750;
          rgba[at + c] = paint[c] * (edge ? 0.48 : detail);
        }
        rgba[at + 3] = 255;
      }
    }
    label(image, region, (l + r) / 2, (t + b) / 2, r - l, b - t);
  }
  return encodePng(image, { opaque: true, background: "#e8edf2" });
}

function modelGuide(
  cubes: EntityLayers[string],
  parts: Parts,
  colors: Buffer[],
) {
  // Render flat colors without the atlas digits. Screen-space digits stay
  // upright even when the game flips the UVs or another part hides the center.
  const image = entityPixels(cubes, (i, j) => ({
    w: 1,
    h: 1,
    p: colors[parts[i].faces[j].region],
  }));
  const { width, height, rgba } = image;
  const ids = new Map(colors.map((c, i) => [c.readUInt32BE(), i]));
  const size = width / 2;
  for (const top of [0, size])
    for (const left of [0, size]) {
      const spots = new Map<number, { x: number; y: number; side: number }>();
      const squares = new Uint16Array(size * size);
      // Largest solid square ending at each visible pixel, within this view.
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const at = 4 * ((top + y) * width + left + x);
          const rgb = rgba.readUInt32BE(at);
          const id = ids.get(rgb);
          if (!id) continue;
          const pos = y * size + x;
          const side =
            1 +
            (x > 0 &&
            y > 0 &&
            rgba.readUInt32BE(at - 4) === rgb &&
            rgba.readUInt32BE(at - 4 * width) === rgb &&
            rgba.readUInt32BE(at - 4 * width - 4) === rgb
              ? Math.min(
                  squares[pos - 1],
                  squares[pos - size],
                  squares[pos - size - 1],
                )
              : 0);
          squares[pos] = side;
          if (side > (spots.get(id)?.side ?? 0))
            spots.set(id, {
              x: left + x + 1 - side / 2,
              y: top + y + 1 - side / 2,
              side,
            });
        }
      for (const [id, { x, y, side }] of spots)
        label(image, id, x, y, side, side);
    }
  return encodePng(
    { width, height, rgba },
    { opaque: true, background: "#eff2e9" },
  );
}

export function uvGuides(
  cubes: EntityLayers[string],
  parts: Parts,
  bytes: Buffer,
) {
  const faces = parts.flatMap((p) => p.faces);
  const colors = Array.from({ length: faces.length + 1 }, (_, id) => color(id));
  return {
    uvMap: textureGuide(decodePng(bytes), faces, colors),
    uvModel: modelGuide(cubes, parts, colors),
  };
}
