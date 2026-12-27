type Rgb = readonly [number, number, number];
import type { PngImage } from "./png.ts";
import { applySpriteShades, SPRITE_SHADE_SHAPES, type SpriteShade } from "./png-sprite-lighting.ts";

export const TRANSPARENT = ".";

const END_OF_LINE = "<end of line>";
const END_OF_FILE = "<end of file>";

export class SpriteError extends Error {
  file: string;
  line: number;
  column: number;
  character: string;

  constructor(file: string, line: number, column: number, character: string, detail: string) {
    super(`${file}:${line}:${column}: ${detail} (character ${JSON.stringify(character)})`);
    this.name = "SpriteError";
    this.file = file;
    this.line = line;
    this.column = column;
    this.character = character;
  }
}

export interface SpritePaletteItem {
  rgb: Rgb | null;
  line: number;
  column: number;
}

export interface SpritePalette {
  name: string;
  items: Map<string, SpritePaletteItem>;
}

export interface SpriteBlock {
  name: string;
  width: number;
  height: number;
  rows: string[];
  line: number;
  palette: SpritePalette;
  shades?: SpriteShade[];
}

export interface SpriteSheet {
  palette: SpritePalette | null;
  sprites: SpriteBlock[];
}

export function parseSpriteSheet(text: string, file = "<text>"): SpriteSheet {
  const lines = text.split(/\r?\n/);
  const sprites: SpriteBlock[] = [];
  const names = new Map<string, number>();
  let palette: SpritePalette | null = null;
  let block: SpriteBlock | null = null;

  const fail = (index: number, column: number, character: string, detail: string): never => {
    throw new SpriteError(file, index + 1, column, character, detail);
  };

  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index];
    const line = raw.trim();
    const indent = raw.length - raw.trimStart().length;
    if (line === "" || line.startsWith("#")) continue;

    if (block !== null) {
      if (line === "end") {
        if (block.rows.length !== block.height) {
          fail(
            index,
            indent + 1,
            "e",
            `sprite "${block.name}" declares ${block.height} row(s) and the block holds ${block.rows.length}; ` +
              `next step: add ${block.height - block.rows.length} row(s) or change the declared height`,
          );
        }
        sprites.push(block);
        block = null;
        continue;
      }
      if (/^(sprite|palette)\b/.test(line)) {
        fail(
          index,
          indent + 1,
          line[0],
          `missing "end": sprite "${block.name}" opened at line ${block.line} and holds ${block.rows.length} of ` +
            `${block.height} row(s); next step: close the block with "end" before this line`,
        );
      }
      if (block.rows.length === block.height) {
        if (/^shade(?:\s|$)/.test(line)) {
          const shade = parseSpriteShade(block, line, (offset, detail) =>
            fail(index, indent + offset + 1, line[offset] ?? END_OF_LINE, detail));
          (block.shades ??= []).push(shade);
          continue;
        }
        fail(
          index,
          indent + 1,
          line[0],
          `long block: sprite "${block.name}" declares ${block.height} row(s) and this is row ${block.rows.length + 1}; ` +
            `next step: change the declared height or move the row into another block`,
        );
      }
      if (line.length !== block.width) {
        const short = line.length < block.width;
        fail(
          index,
          indent + (short ? line.length : block.width) + 1,
          short ? END_OF_LINE : line[block.width],
          `${short ? "short" : "long"} row: width ${block.width} declares ${block.width} characters and this row has ` +
            `${line.length}; next step: ${short ? "add" : "remove"} ${Math.abs(block.width - line.length)} character(s)`,
        );
      }
      for (let column = 0; column < line.length; column += 1) {
        const key = line[column];
        if (key === TRANSPARENT) continue;
        const declared = block.palette.items.get(key);
        if (declared === undefined) {
          fail(
            index,
            indent + column + 1,
            key,
            `undeclared key ${JSON.stringify(key)}: the palette "${block.palette.name}" declares ` +
              `${[...block.palette.items.keys()].join(" ")}; next step: declare ${key} = #RRGGBB above the sprite`,
          );
        }
      }
      block.rows.push(line);
      continue;
    }

    if (line === "end") {
      fail(index, indent + 1, "e", '"end" closes no sprite block; next step: remove it or open a sprite above it');
    }

    if (line.startsWith("palette")) {
      const match = /^palette\s+(\S+)$/.exec(line);
      if (match === null) {
        fail(
          index,
          indent + 1,
          line[0],
          `palette line is not "palette <name>": next step: write one name and no other word on the line`,
        );
      }
      palette = { name: match![1], items: new Map() };
      continue;
    }

    if (line.startsWith("sprite")) {
      const match = /^sprite\s+(\S+)\s+(\d+)x(\d+)(.*)$/.exec(line);
      if (match === null) {
        fail(
          index,
          indent + 1,
          line[0],
          `sprite line is not "sprite <name> <W>x<H>": next step: write the name then the two sizes, as in ` +
            `"sprite potion 16x16"`,
        );
      }
      const [, name, widthText, heightText, rest] = match!;
      if (rest.trim() !== "") {
        const token = rest.trim().split(/\s+/)[0];
        const column = indent + line.indexOf(token) + 1;
        fail(
          index,
          column,
          token[0],
          `unknown token ${JSON.stringify(token)}: a sprite line is "sprite <name> <W>x<H>" and takes no options; ` +
            `next step: remove the token or write it as a "#" comment`,
        );
      }
      if (palette === null) {
        fail(
          index,
          indent + 1,
          line[0],
          `sprite with no palette line: sprite "${name}" starts with no palette above it, so no key is declared; ` +
            `next step: add "palette custom" and its items above this line`,
        );
      }
      const width = Number(widthText);
      const height = Number(heightText);
      if (width < 1 || height < 1) {
        fail(
          index,
          indent + 1,
          line[0],
          `sprite size ${width}x${height}: a size is at least 1x1; next step: declare the real size`,
        );
      }
      if (names.has(name)) {
        fail(
          index,
          indent + line.indexOf(name) + 1,
          name[0],
          `duplicate sprite name ${JSON.stringify(name)}: the name is the PNG file name and line ${names.get(name)} ` +
            `already uses it; next step: give the block another name`,
        );
      }
      names.set(name, index + 1);
      block = { name, width, height, rows: [], line: index + 1, palette: palette! };
      continue;
    }

    const declared = /^(\S)\s*=\s*(.*)$/.exec(line);
    if (declared === null) {
      fail(
        index,
        indent + 1,
        line[0],
        "unexpected line: a line is a palette item, a palette line, a sprite line, \"end\", a comment or blank; " +
          `next step: write a key and a colour, as in "k = #243246"`,
      );
    }
    const [, key, value] = declared!;
    if (palette === null) {
      fail(
        index,
        indent + 1,
        key,
        `palette item with no palette line: no "palette <name>" line is above it; next step: open a palette above ` +
          `this key`,
      );
    }
    const keyColumn = indent + 1;
    const first = palette!.items.get(key);
    if (first !== undefined) {
      fail(
        index,
        keyColumn,
        key,
        `duplicate key ${JSON.stringify(key)}: the palette "${palette!.name}" already declares it at line ${first.line}, ` +
          `column ${first.column}; next step: keep one declaration and give the other colour another key`,
      );
    }
    if (key === TRANSPARENT) {
      if (value.trim() !== "transparent") {
        fail(
          index,
          keyColumn,
          key,
          `key "." is reserved for transparent and cannot hold a colour; next step: write ". = transparent" and ` +
            `declare this colour under another key`,
        );
      }
      palette!.items.set(key, { rgb: null, line: index + 1, column: keyColumn });
      continue;
    }
    if (value.trim() === "transparent") {
      fail(
        index,
        indent + line.indexOf("transparent") + 1,
        "t",
        `key ${JSON.stringify(key)} declares transparent: only "." is transparent; next step: write the key as "." or ` +
          `declare this key a colour`,
      );
    }
    const rgb = parseColour(value.trim(), index, indent + line.indexOf(value.trim()) + 1, fail);
    palette!.items.set(key, { rgb, line: index + 1, column: keyColumn });
  }

  if (block !== null) {
    const missing = block.height - block.rows.length;
    fail(
      lines.length,
      1,
      END_OF_FILE,
      `missing "end": sprite "${block.name}" opened at line ${block.line} and the file ends after ` +
        `${block.rows.length} of ${block.height} row(s); next step: ` +
        (missing > 0 ? `add ${missing} row(s) and then "end"` : `add "end" after the last row`),
    );
  }
  return { palette, sprites };
}

function parseSpriteShade(
  block: SpriteBlock,
  line: string,
  fail: (offset: number, detail: string) => never,
): SpriteShade {
  const fields = [...line.matchAll(/\S+/g)];
  if (fields.length !== 9) {
    fail(0, "shade line must be \"shade <shape> <x> <y> <width> <height> <dark-key> <base-key> <light-key>\"");
  }

  const [, shapeField, xField, yField, widthField, heightField, darkField, baseField, lightField] = fields;
  const shape = SPRITE_SHADE_SHAPES.find((value) => value === shapeField[0])
    ?? fail(shapeField.index ?? 0, "shade shape must be cylinder_upright, cylinder_side, sphere or bevel");
  const x = Number(xField[0]);
  const y = Number(yField[0]);
  const width = Number(widthField[0]);
  const height = Number(heightField[0]);
  if ([xField, yField, widthField, heightField].some((field) => !/^\d+$/.test(field[0])) ||
      width < 1 || height < 1 || x + width > block.width || y + height > block.height) {
    fail(xField.index ?? 0, "shade rectangle must use whole numbers and fit inside the sprite");
  }

  for (const field of [darkField, baseField, lightField]) {
    const rgb = block.palette.items.get(field[0])?.rgb;
    if (!rgb) {
      fail(field.index ?? 0, `shade colours must use declared opaque keys`);
    }
  }

  const baseKey = baseField[0];
  const containsBase = block.rows.slice(y, y + height).some((row) => {
    const at = row.indexOf(baseKey, x);
    return at >= 0 && at < x + width;
  });
  if (!containsBase) fail(baseField.index ?? 0, "shade rectangle does not contain the base key");

  return { shape, x, y, width, height, darkKey: darkField[0], baseKey, lightKey: lightField[0] };
}

function parseColour(
  text: string,
  index: number,
  column: number,
  fail: (index: number, column: number, character: string, detail: string) => never,
): Rgb {
  let bad = -1;
  if (!text.startsWith("#")) bad = 0;
  else {
    for (let at = 1; at < text.length && bad === -1; at += 1) {
      if (!/[0-9a-fA-F]/.test(text[at])) bad = at;
    }
    if (bad === -1 && text.length - 1 !== 6) bad = Math.min(text.length, 7);
  }
  if (bad !== -1) {
    fail(
      index,
      column + bad,
      bad >= text.length ? END_OF_LINE : text[bad],
      `colour ${JSON.stringify(text)} is not six hex digits: it has ${text.startsWith("#") ? text.length - 1 : 0} ` +
        `after the "#"; next step: write #RRGGBB with exactly six hex digits`,
    );
  }
  const value = text.slice(1);
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
}

export function renderSprite(block: SpriteBlock, palette: SpritePalette): PngImage {
  const colourForKey = (key: string): Rgb => {
    const declared = palette.items.get(key);
    if (declared === undefined || declared.rgb === null)
      throw new Error(`sprite "${block.name}" uses key ${JSON.stringify(key)}, which the palette "${palette.name}" does not declare`);
    return declared.rgb;
  };
  const rgba = Buffer.alloc(block.width * block.height * 4);
  for (let y = 0; y < block.rows.length; y += 1) {
    const row = block.rows[y];
    for (let x = 0; x < row.length; x += 1) {
      const key = row[x];
      if (key === TRANSPARENT) continue;
      const at = (y * block.width + x) * 4;
      rgba.set(colourForKey(key), at);
      rgba[at + 3] = 255;
    }
  }
  const image = { width: block.width, height: block.height, rgba };
  if (block.shades) applySpriteShades(image, block.rows, block.shades, colourForKey);
  return image;
}

export function scaleImage(image: PngImage, factor: number): PngImage {
  if (!Number.isInteger(factor) || factor < 1) throw new Error(`scale must be a whole number of at least 1, got ${factor}`);
  if (factor === 1) return image;
  const width = image.width * factor;
  const height = image.height * factor;
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const from = (Math.floor(y / factor) * image.width + Math.floor(x / factor)) * 4;
      image.rgba.copy(rgba, (y * width + x) * 4, from, from + 4);
    }
  }
  return { width, height, rgba };
}
