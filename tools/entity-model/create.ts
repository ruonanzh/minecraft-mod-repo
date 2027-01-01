import { randomUUID } from "node:crypto";
import type { Vec } from "./bbmodel.ts";

type Box = {
  name?: string;
  from: Vec;
  to: Vec;
  uv?: [number, number];
  mirror?: boolean;
  inflate?: number;
  rotation?: Vec;
  pivot?: Vec;
};
type Draft = {
  name: string;
  width: number;
  height: number;
  texture: Buffer;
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

// Keep explicit UVs in place, including intentionally shared regions.
// The free space search packs complete box nets, without rotating any face.
function allocator({ width, height, bones }: Draft) {
  function size(c: Box) {
    const [x, y, z] = c.to.map((v, i) => v - c.from[i]);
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
  const { name, width, height, bones, texture } = draft;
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
      return {
        type: "cube",
        uuid,
        name: c.name ?? b.name + "_" + i,
        from: c.from,
        to: c.to,
        origin: c.pivot ?? b.pivot,
        rotation: c.rotation ?? [0, 0, 0],
        box_uv: true,
        uv_offset: pack(c),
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
