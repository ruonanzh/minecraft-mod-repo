import { randomUUID } from "node:crypto";
import {
  decodePng,
  encodePng,
  MAX_IMAGE_PIXELS,
  type PngImage,
} from "../../.pi/lib/png.ts";
import type { Vec } from "./bbmodel.ts";
import { boxUV } from "./box-uv.ts";

type Face = keyof ReturnType<typeof boxUV>;
type Box = {
  name?: string;
  from: Vec;
  to: Vec;
  uv?: [number, number];
  fill?: string;
  faces?: Partial<Record<Face, string | string[]>>;
  mirror?: boolean;
  inflate?: number;
  rotation?: Vec;
  pivot?: Vec;
};
type Draft = {
  name: string;
  width: number;
  height: number;
  texture?: Buffer;
  palette?: Record<string, string>;
  bones: {
    name: string;
    parent?: string;
    pivot: Vec;
    rotation?: Vec;
    cubes?: Box[];
  }[];
  clips?: {
    name: string;
    length: number;
    loop?: boolean;
    tracks: {
      bone: string;
      channel: "position" | "rotation" | "scale";
      keys: [number, number, number, number, ("linear" | "catmullrom")?][];
    }[];
  }[];
};

// Subtracting decimal coordinates can leave a whole pixel just above or below an integer.
function textureSize({ from, to }: Box) {
  return to.map((end, i) => {
    const size = end - from[i];
    const whole = Math.round(size);
    const error = Number.EPSILON * Math.max(Math.abs(end), Math.abs(from[i]));
    return Math.abs(size - whole) <= error ? whole : size;
  });
}

// Keep explicit UVs in place, including intentionally shared regions.
// The free space search packs complete box nets, without rotating any face.
function allocator({ width, height, bones }: Draft) {
  function size(c: Box) {
    const [x, y, z] = textureSize(c);
    return [Math.ceil(2 * (x + z)), Math.ceil(y + z)];
  }
  const used = bones.flatMap((b) =>
    (b.cubes ?? []).flatMap((c) => (c.uv ? [[...c.uv, ...size(c)]] : [])),
  );
  return (c: Box): [number, number] => {
    if (c.uv) return c.uv;
    const [w, h] = size(c);
    used.sort((a, b) => a[0] - b[0]);
    const rows = new Set([0, ...used.map(([, y, , dy]) => y + dy)]);
    for (const v of [...rows].sort((a, b) => a - b)) {
      if (v + h > height) break;
      let u = 0;
      for (const [x, y, dx, dy] of used) {
        if (y >= v + h || y + dy <= v || x + dx <= u) continue;
        if (u + w <= x) break;
        u = x + dx;
      }
      if (u + w <= width) {
        used.push([u, v, w, h]);
        return [u, v];
      }
    }
    throw Error(
      "MODEL_UV: No space for this box. Increase the texture size or supply its UV offset.",
    );
  };
}

function canvas({ texture, width, height }: Draft): PngImage {
  if (
    ![width, height].every((n) => Number.isInteger(n) && n > 0) ||
    width * height > MAX_IMAGE_PIXELS
  )
    throw Error(
      "MODEL_PAINT: Use positive integer texture dimensions within the PNG size limit.",
    );
  if (!texture)
    return { width, height, rgba: Buffer.alloc(width * height * 4) };
  const base = decodePng(texture);
  if (base.width !== width || base.height !== height)
    throw Error(
      `MODEL_PAINT: For face painting, use a ${width} x ${height} PNG to match the UV map.`,
    );
  return base;
}

function paintBox(
  image: PngImage,
  cube: Box,
  name: string,
  [u, v]: [number, number],
  palette: Draft["palette"] = {},
) {
  const fail = (msg: string): never => {
    throw Error("MODEL_PAINT: " + name + " " + msg);
  };
  const [w, h, d] = textureSize(cube);
  if (![w, h, d, u, v].every((n) => Number.isInteger(n) && n >= 0))
    fail("needs whole, nonnegative sizes and UV offsets for face painting.");
  if (u + 2 * (w + d) > image.width || v + h + d > image.height)
    fail(
      "extends outside the texture. Omit uv for automatic placement or increase the texture size.",
    );
  const regions = boxUV(w, h, d);
  for (const key of Object.keys(cube.faces ?? {}))
    if (!Object.hasOwn(regions, key))
      fail(
        "has unknown face " +
          key +
          ". Use " +
          Object.keys(regions).join(", ") +
          ".",
      );

  for (const side of Object.keys(regions) as Face[]) {
    const face = !cube.mirror
      ? side
      : side === "left"
        ? "right"
        : side === "right"
          ? "left"
          : side;
    const spec = cube.faces?.[face];
    if (spec === undefined && cube.fill === undefined) continue;
    const [left, top, right, bottom] = regions[side];
    const cols = right - left,
      rows = Math.abs(bottom - top);
    const color = (key: string) => {
      const hex = palette[key] ?? key;
      if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(hex))
        fail(
          `${face} has unknown color ${key}. Use a palette key, #RRGGBB or #RRGGBBAA.`,
        );
      return Number.parseInt(hex.slice(1).padEnd(8, "f"), 16);
    };
    const base = cube.fill === undefined ? undefined : color(cube.fill);
    if (spec !== undefined && typeof spec !== "string" && !Array.isArray(spec))
      fail(face + " needs a color or an array of pixel rows.");
    if (Array.isArray(spec) && spec.length !== rows)
      fail(`${face} needs ${rows} rows of ${cols} pixels, got ${spec.length}.`);
    for (let j = 0; j < rows; j++) {
      const row = Array.isArray(spec) ? Array.from(spec[j] ?? "") : undefined;
      if (row && row.length !== cols)
        fail(`${face} row ${j + 1} needs ${cols} pixels, got ${row.length}.`);
      const y = v + (top < bottom ? top + j : top - 1 - j);
      for (let i = 0; i < cols; i++) {
        const key = typeof spec === "string" ? spec : row?.[i];
        const pixel = key === undefined || key === "." ? base : color(key);
        if (pixel === undefined) continue;
        const x = u + (cube.mirror ? right - 1 - i : left + i);
        image.rgba.writeUInt32BE(pixel, 4 * (y * image.width + x));
      }
    }
  }
}

type GroupNode = { uuid: string; children: (string | GroupNode)[] };
type Key = {
  uuid: string;
  channel: string;
  time: number;
  interpolation: string;
  data_points: { x: number; y: number; z: number }[];
};

// The authoring API uses Blockbench space: absolute positions, Y up, feet at zero.
export function createModel(draft: Draft) {
  const { name, width, height, bones } = draft;
  let image: PngImage | undefined;
  const pack = allocator(draft);
  const groups = bones.map((b) => ({
    uuid: randomUUID(),
    name: b.name,
    origin: b.pivot,
    rotation: b.rotation ?? [0, 0, 0],
  }));
  const nodes = new Map<string, GroupNode>(
    groups.map((g) => [g.name, { uuid: g.uuid, children: [] }]),
  );
  if (nodes.size !== groups.length)
    throw Error("MODEL_BONE: Give each bone a unique name.");
  const node = (name: string) => {
    const value = nodes.get(name);
    if (!value)
      throw Error(
        "MODEL_BONE: Unknown bone " + name + ". Check the bone names.",
      );
    return value;
  };
  const outliner: GroupNode[] = [];
  const elements = bones.flatMap((b) => {
    const group = node(b.name);
    const cubes = (b.cubes ?? []).map((c, i) => {
      const uuid = randomUUID();
      group.children.push(uuid);
      const sides = ["north", "east", "south", "west", "up", "down"];
      const label = c.name ?? b.name + "_" + i;
      const offset = pack(c);
      if (c.fill !== undefined || c.faces !== undefined) {
        image ??= canvas(draft);
        paintBox(image, c, label, offset, draft.palette);
      }
      return {
        type: "cube",
        uuid,
        name: label,
        from: c.from,
        to: c.to,
        origin: c.pivot ?? b.pivot,
        rotation: c.rotation ?? [0, 0, 0],
        box_uv: true,
        uv_offset: offset,
        mirror_uv: c.mirror ?? false,
        inflate: c.inflate ?? 0,
        faces: Object.fromEntries(sides.map((k) => [k, { texture: 0 }])),
      };
    });
    if (b.parent) node(b.parent).children.push(group);
    else outliner.push(group);
    return cubes;
  });
  const parents = new Map(bones.map((b) => [b.name, b.parent]));
  for (const b of bones) {
    const seen = new Set([b.name]);
    for (let p = b.parent; p; p = parents.get(p)) {
      if (seen.has(p))
        throw Error("MODEL_BONE: Check the parent cycle at " + p + ".");
      seen.add(p);
    }
  }
  const animations = (draft.clips ?? []).map((c) => {
    const animators: Record<
      string,
      { type: string; name: string; keyframes: Key[] }
    > = {};
    for (const t of c.tracks) {
      const track = (animators[node(t.bone).uuid] ??= {
        type: "bone",
        name: t.bone,
        keyframes: [],
      });
      for (const [time, x, y, z, interpolation = "linear"] of t.keys) {
        track.keyframes.push({
          uuid: randomUUID(),
          channel: t.channel,
          time,
          interpolation,
          data_points: [{ x, y, z }],
        });
      }
    }
    return {
      uuid: randomUUID(),
      name: c.name,
      length: c.length,
      loop: c.loop ? "loop" : "once",
      animators,
    };
  });
  const texture = image ? encodePng(image) : draft.texture;
  if (!texture)
    throw Error(
      "MODEL_PAINT: Supply a texture PNG or paint a cube with fill or faces.",
    );
  return {
    meta: {
      format_version: "5.0",
      model_format: "modded_entity",
      box_uv: true,
    },
    name,
    modded_entity_flip_y: true,
    resolution: { width, height },
    groups,
    outliner,
    elements,
    textures: [
      {
        uuid: randomUUID(),
        name: name + ".png",
        width,
        height,
        internal: true,
        source: "data:image/png;base64," + texture.toString("base64"),
      },
    ],
    animations,
  };
}
