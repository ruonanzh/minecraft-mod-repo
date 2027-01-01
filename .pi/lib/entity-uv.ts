import { drawNumber } from "./asset-sheet.ts";
import { previewUnit } from "./art-views.ts";
import { entityPixels, uvBounds, type entityParts } from "./entity-geometry.ts";
import type { EntityLayers } from "./entity-layers.ts";
import { encodePng, type PngImage } from "./png.ts";

type Parts = ReturnType<typeof entityParts>;
type Face = Parts[number]["faces"][number];
const ink = 0x162233ff;

// Count each intersecting texel once, even on rotated and mirrored faces.
function regionBounds(source: PngImage, uv: number[]) {
  const [l, t, r, b] = uvBounds(uv);
  const x = Math.max(0, Math.floor(l)),
    y = Math.max(0, Math.floor(t));
  const w = Math.min(source.width, Math.ceil(r)) - x;
  const h = Math.min(source.height, Math.ceil(b)) - y;
  if (l === r || t === b || w <= 0 || h <= 0) return;
  return { x, y, w, h };
}

function countAlpha(source: PngImage, face: Face) {
  const box = regionBounds(source, face.uv);
  if (!box) return { transparent: 0, partial: 0, total: 0 };
  const { x, y, w, h } = box;
  let transparent = 0,
    partial = 0;
  for (let v = y; v < y + h; v++) {
    for (let u = x; u < x + w; u++) {
      const alpha = source.rgba[4 * (v * source.width + u) + 3];
      if (alpha === 0) transparent++;
      else if (alpha < 255) partial++;
    }
  }
  return { transparent, partial, total: w * h };
}

export function withFaceAlpha(parts: Parts, source: PngImage) {
  const counts = new Map<number, ReturnType<typeof countAlpha>>();
  return parts.map((part) => ({
    ...part,
    faces: part.faces.map((face) => {
      const alpha = counts.get(face.region) ?? countAlpha(source, face);
      counts.set(face.region, alpha);
      return { ...face, alpha };
    }),
  }));
}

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
  source?: PngImage,
) {
  // Render flat colors without the atlas digits. Screen-space digits stay
  // upright even when the game flips the UVs or another part hides the center.
  // Each region has its own color, even when two UV rectangles overlap.
  function tint(face: Face) {
    const paint = colors[face.region];
    const box = source && regionBounds(source, face.uv);
    if (!box || !source) return { w: 1, h: 1, p: paint };
    const { x, y, w, h } = box;
    const p = Buffer.alloc(w * h * 4, paint);
    for (let v = 0; v < h; v++) {
      for (let u = 0; u < w; u++) {
        p[4 * (v * w + u) + 3] =
          source.rgba[4 * ((y + v) * source.width + x + u) + 3];
      }
    }
    return {
      w,
      h,
      p,
      crop: { x, y, width: source.width, height: source.height },
    };
  }
  const textures = new Map<number, ReturnType<typeof tint>>();
  const image = entityPixels(cubes, (i, j) => {
    const face = parts[i].faces[j];
    const texture = textures.get(face.region) ?? tint(face);
    textures.set(face.region, texture);
    return texture;
  });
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
  source: PngImage,
  guide: "texture" | "geometry",
) {
  const faces = parts.flatMap((p) => p.faces);
  const colors = Array.from({ length: faces.length + 1 }, (_, id) => color(id));
  return {
    uvMap: textureGuide(source, faces, colors),
    uvModel: modelGuide(
      cubes,
      parts,
      colors,
      guide === "texture" ? source : undefined,
    ),
  };
}
