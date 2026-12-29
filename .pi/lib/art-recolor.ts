// Color transforms and edge shading adapted from tmodloader-mod-repo 18228f4.
import type { PngImage } from "./png.ts";
type Rgb = [number, number, number];
function isRgbHex(color: string) {
  return typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color);
}
function rgb(color: string): Rgb {
  const [r, g, b] = Buffer.from(color.slice(1), "hex");
  return [r, g, b];
}

export type RecolorOptions = {
  mode?: "map" | "hue" | "gradient";
  map?: Record<string, string>;
  targetColor?: string;
  gradient?: string[];
  outline?: "uniform" | "adaptive";
  outlineStrength?: number;
};

function recolorColor(value: string) {
  if (!isRgbHex(value))
    throw Error("INVALID_COLOR: Use #RRGGBB for each color.");
  return rgb(value);
}

// Rec. 709 weights on encoded RGB channels, normalized to [0, 1].
function brightness([r, g, b]: Rgb) {
  return (2126 * r + 7152 * g + 722 * b) / 2550000;
}

function colorTransform(
  options: RecolorOptions,
): (pixel: Rgb) => number[] | undefined {
  const { mode, map, targetColor, gradient } = options;
  if (
    (mode !== "map" && map !== undefined) ||
    (mode !== "hue" && targetColor !== undefined) ||
    (mode !== "gradient" && gradient !== undefined)
  )
    throw Error(
      "INVALID_OPTIONS: Supply only the color inputs for the selected mode.",
    );
  switch (mode) {
    case "map": {
      if (
        !map ||
        typeof map !== "object" ||
        Array.isArray(map) ||
        !Object.keys(map).length
      )
        throw Error(
          "INVALID_MAP: Provide at least one #RRGGBB to #RRGGBB pair.",
        );
      const replacements = new Map<string, Rgb>();
      for (const [from, to] of Object.entries(map)) {
        const key = recolorColor(from).join(",");
        if (replacements.has(key))
          throw Error("INVALID_MAP: Specify each source color only once.");
        replacements.set(key, recolorColor(to));
      }
      return (pixel) => replacements.get(pixel.join(","));
    }
    case "hue": {
      if (!targetColor)
        throw Error("INVALID_TARGET_COLOR: Provide targetColor as #RRGGBB.");
      const target = recolorColor(targetColor);
      const low = Math.min(...target);
      const span = Math.max(...target) - low;
      if (!span)
        throw Error(
          "INVALID_TARGET_COLOR: Choose a non-gray targetColor with a defined hue.",
        );
      // HSL saturation and lightness depend only on the channel extrema.
      return (pixel) => {
        const min = Math.min(...pixel);
        const range = Math.max(...pixel) - min;
        return target.map((c) => min + Math.round(((c - low) * range) / span));
      };
    }
    case "gradient": {
      if (!Array.isArray(gradient) || gradient.length < 2)
        throw Error("INVALID_GRADIENT: Provide at least two #RRGGBB stops.");
      const stops = Array.from(gradient, recolorColor);
      if (
        stops.some(
          (stop, i) => i > 0 && brightness(stop) < brightness(stops[i - 1]),
        )
      )
        throw Error("INVALID_GRADIENT: Order stops from dark to light.");
      return (pixel) => {
        const position = brightness(pixel) * (stops.length - 1);
        const i = Math.min(Math.floor(position), stops.length - 2);
        return stops[i].map((c, j) =>
          Math.round(c + (stops[i + 1][j] - c) * (position - i)),
        );
      };
    }
    default:
      throw Error("INVALID_MODE: Choose map, hue or gradient.");
  }
}
// Count the shorter opaque span through an edge pixel, in logical blocks.
// Darkening rises exponentially from 16% at one block to 80% at eight.
function edgeShade(
  image: PngImage,
  x: number,
  y: number,
  block: number,
  fw: number,
  fh: number,
) {
  const { width, height, rgba } = image;
  const maxThickness = 8;
  function span(dx: number, dy: number) {
    let length = 1;
    for (const sign of [-1, 1]) {
      for (let n = 1; length < maxThickness; n++) {
        const px = x + sign * n * dx;
        const py = y + sign * n * dy;
        if (
          Math.floor(px / fw) !== Math.floor(x / fw) ||
          Math.floor(py / fh) !== Math.floor(y / fh) ||
          px < 0 ||
          py < 0 ||
          px >= width ||
          py >= height ||
          !rgba[4 * (py * width + px) + 3]
        )
          break;
        length++;
      }
    }
    return length;
  }
  const thickness = Math.min(span(block, 0), span(0, block));
  return 1 - 0.16 * 5 ** ((thickness - 1) / (maxThickness - 1));
}

export function transformArt(
  image: PngImage,
  options: RecolorOptions,
  mask?: PngImage,
  frameWidth = image.width,
  frameHeight = image.height,
) {
  const { width, height, rgba } = image;
  if (mask && (mask.width !== width || mask.height !== height))
    throw Error("INVALID_MASK: Match the source dimensions.");
  const transform = options.mode ? colorTransform(options) : undefined;
  const { outline, outlineStrength = 0.5 } = options;
  if (
    !Number.isFinite(outlineStrength) ||
    outlineStrength < 0 ||
    outlineStrength > 1
  )
    throw Error("INVALID_OUTLINE_STRENGTH: Use a number from 0 to 1.");
  if (!transform && !outline)
    throw Error("INVALID_MODE: Choose map, hue, gradient or an outline.");
  if (!transform && (options.map || options.targetColor || options.gradient))
    throw Error("INVALID_MODE: Set a recolor mode for color options.");
  if (outline && outline !== "uniform" && outline !== "adaptive")
    throw Error("INVALID_OUTLINE: Choose uniform or adaptive.");
  let changed = 0;
  // Frame boundaries are separate silhouettes even on a vertical strip.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x);
      if (!rgba[i + 3] || (mask && !mask.rgba[i + 3])) continue;
      const before = rgba.readUInt32BE(i);
      const color = transform?.([rgba[i], rgba[i + 1], rgba[i + 2]]);
      if (color) rgba.set(color, i);
      if (
        outline &&
        outlineStrength > 0 &&
        (x % frameWidth === 0 ||
          x % frameWidth === frameWidth - 1 ||
          y % frameHeight === 0 ||
          y % frameHeight === frameHeight - 1 ||
          !rgba[i - 1] ||
          !rgba[i + 7] ||
          !rgba[i + 3 - width * 4] ||
          !rgba[i + 3 + width * 4])
      ) {
        const shade =
          outline === "uniform"
            ? 0.52
            : edgeShade(image, x, y, 1, frameWidth, frameHeight);
        // Blend with the rounded full-strength pixel to match the two PNGs.
        for (let c = 0; c < 3; c++) {
          const source = rgba[i + c];
          const full = Math.round(source * shade);
          rgba[i + c] = Math.round(source + (full - source) * outlineStrength);
        }
      }
      if (before !== rgba.readUInt32BE(i)) changed++;
    }
  }
  return changed;
}
