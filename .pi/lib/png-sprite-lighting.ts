type Rgb = readonly [number, number, number];
import type { PngImage } from "./png.ts";

export const SPRITE_SHADE_SHAPES = ["cylinder_upright", "cylinder_side", "sphere", "bevel"] as const;

export interface SpriteShade {
  shape: (typeof SPRITE_SHADE_SHAPES)[number];
  x: number;
  y: number;
  width: number;
  height: number;
  darkKey: string;
  baseKey: string;
  lightKey: string;
}

// Light from the upper left, with a broad middle band to keep the base colour visible.
const DARK = 1;
const BASE = 2;
const LIGHT = 3;
const CARDINAL_NEIGHBOURS: ReadonlyArray<readonly [number, number]> = [[-1, 0], [1, 0], [0, -1], [0, 1]];

function toneAt(x: number, y: number, { shape, width, height }: SpriteShade): number {
  if (shape === "bevel") {
    // A flat face keeps its base. Only the one-pixel rim takes a light or dark tone.
    if ((x === 0 && width > 2) || (y === 0 && height > 2)) return LIGHT;
    if ((x === width - 1 && width > 2) || (y === height - 1 && height > 2)) return DARK;
    return BASE;
  }

  const nx = shape === "cylinder_side" ? 0 : (2 * x + 1) / width - 1;
  const ny = shape === "cylinder_upright" ? 0 : (2 * y + 1) / height - 1;
  const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
  const brightness = -0.46 * nx - 0.55 * ny + 0.697 * nz;
  if (brightness > 0.77) return LIGHT;
  if (brightness < 0.38) return DARK;
  return BASE;
}

export function applySpriteShades(
  image: PngImage,
  rows: readonly string[],
  shades: readonly SpriteShade[],
  colourForKey: (key: string) => Rgb,
): void {
  for (const shade of shades) {
    const { x: left, y: top, width, height } = shade;
    const tones = new Uint8Array(width * height);
    const dark = colourForKey(shade.darkKey);
    const base = colourForKey(shade.baseKey);
    const light = colourForKey(shade.lightKey);

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        // Match the authored keys before any shading. A new tone never expands the next mask.
        if (rows[top + y][left + x] === shade.baseKey) tones[y * width + x] = toneAt(x, y, shade);
      }
    }

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const tone = tones[y * width + x];
        if (tone === 0) continue;
        let rgb = base;
        if (tone !== BASE) {
          const key = tone === DARK ? shade.darkKey : shade.lightKey;
          const joinsTone = CARDINAL_NEIGHBOURS.some(([dx, dy]) => {
            const nx = x + dx;
            const ny = y + dy;
            if (rows[top + ny]?.[left + nx] === key) return true;
            return nx >= 0 && nx < width && ny >= 0 && ny < height && tones[ny * width + nx] === tone;
          });
          if (joinsTone) rgb = tone === DARK ? dark : light;
        }
        image.rgba.set(rgb, ((top + y) * image.width + left + x) * 4);
      }
    }
  }
}
