import { decodePng } from "../../.pi/lib/png.ts";

export type Vec = [number, number, number];
export type Cube = {
  from: Vec;
  size: Vec;
  uv: [number, number];
  mirror: boolean;
  inflate: number;
};
export type Bone = {
  name: string;
  parent?: string;
  pivot: Vec;
  rotation: Vec;
  cubes: Cube[];
};
export type Track = {
  bone: string;
  target: "minecraft:position" | "minecraft:rotation" | "minecraft:scale";
  keyframes: {
    timestamp: number;
    target: Vec;
    interpolation: "minecraft:linear" | "minecraft:catmullrom";
  }[];
};
export type Clip = {
  name: string;
  length: number;
  loop: boolean;
  animations: Track[];
};
export type Model = {
  name: string;
  width: number;
  height: number;
  texture: Buffer;
  bones: Bone[];
  clips: Clip[];
  warnings: string[];
};

type Node = { uuid: string; children?: (string | Node)[] };
type Group = {
  uuid: string;
  name: string;
  origin: Vec;
  rotation?: Vec;
  export?: boolean;
};
type Box = Group & {
  type: string;
  from: Vec;
  to: Vec;
  uv_offset: [number, number];
  mirror_uv?: boolean;
  inflate?: number;
  box_uv?: boolean;
};
type Frame = {
  time: number;
  channel: string;
  interpolation?: string;
  data_points: { x: unknown; y: unknown; z: unknown }[];
};
type Animation = {
  name: string;
  length: number;
  loop: string;
  animators: Record<string, { name?: string; keyframes: Frame[] }>;
};
type Source = {
  meta: { model_format: string; format_version: string; box_uv?: boolean };
  name?: string;
  resolution: { width: number; height: number };
  modded_entity_flip_y?: boolean;
  groups: Group[];
  elements: Box[];
  outliner: (string | Node)[];
  textures: { source: string }[];
  animations?: Animation[];
};

function invalid(message: string): never {
  throw Error("MODEL_FORMAT: " + message);
}
function num(n: unknown): number {
  if (
    (typeof n === "number" || (typeof n === "string" && n.trim())) &&
    Number.isFinite(Number(n))
  )
    return Number(n) || 0;
  return invalid("Use numeric coordinates and keyframes.");
}
const zero: Vec = [0, 0, 0];
function vec(a: Vec): Vec {
  if (!Array.isArray(a) || a.length !== 3)
    invalid("Supply three numeric coordinates.");
  return [num(a[0]), num(a[1]), num(a[2])];
}
function rotation([x, y, z]: Vec): Vec {
  return [-x || 0, -y || 0, z];
}

function motion(
  clip: Animation,
  names: Map<string, string>,
  warnings: string[],
): Clip {
  const animations: Track[] = [];
  for (const [uuid, animator] of Object.entries(clip.animators ?? {})) {
    if (!animator.keyframes?.length) continue;
    const bone = names.get(uuid);
    if (!bone) {
      warnings.push(
        clip.name + ": no matching bone for " + (animator.name ?? uuid) + ".",
      );
      continue;
    }
    const tracks = new Map<string, Track>();
    for (const k of animator.keyframes) {
      const channel = k.channel;
      if (
        channel !== "position" &&
        channel !== "rotation" &&
        channel !== "scale"
      )
        invalid("Use position, rotation or scale tracks.");
      const interpolation = k.interpolation ?? "linear";
      if (interpolation !== "linear" && interpolation !== "catmullrom")
        invalid("Use linear or Catmull-Rom interpolation.");
      if (k.data_points?.length !== 1)
        invalid("Use one numeric point per keyframe.");
      const { x, y, z } = k.data_points[0];
      const values: Vec = [num(x), num(y), num(z)];
      // NeoForge maps position Y, converts degrees and subtracts the scale baseline on load.
      if (channel === "position") values[0] = -values[0] || 0;
      let track = tracks.get(channel);
      if (!track) {
        track = {
          bone,
          target: ("minecraft:" + channel) as Track["target"],
          keyframes: [],
        };
        tracks.set(channel, track);
        animations.push(track);
      }
      track.keyframes.push({
        timestamp: num(k.time),
        target: channel === "rotation" ? rotation(values) : values,
        interpolation:
          interpolation === "linear"
            ? "minecraft:linear"
            : "minecraft:catmullrom",
      });
    }
  }
  for (const t of animations)
    t.keyframes.sort((a, b) => a.timestamp - b.timestamp);
  const length = num(clip.length);
  if (length <= 0) invalid("Give the animation a positive length in seconds.");
  return { name: clip.name, length, loop: clip.loop === "loop", animations };
}

// Keep geometry in the same space as CubeListBuilder. Pivots are relative to
// the parent. Cube offsets are relative to their own bone. Angles are degrees.
export function parseModel(raw: unknown): Model {
  const data = raw as Source;
  if (
    data?.meta?.model_format !== "modded_entity" ||
    data.meta.format_version !== "5.0" ||
    data.meta.box_uv === false ||
    data.modded_entity_flip_y === false
  ) {
    invalid(
      "Use a Blockbench 5.0 modded_entity project with box UVs and Flip Y enabled.",
    );
  }
  const source = data.textures?.[0]?.source;
  if (
    data.textures?.length !== 1 ||
    !source?.startsWith("data:image/png;base64,")
  )
    invalid("Use one embedded PNG in the project.");
  const texture = Buffer.from(
    source.slice("data:image/png;base64,".length),
    "base64",
  );
  const image = decodePng(texture);
  const width = num(data.resolution?.width),
    height = num(data.resolution?.height);
  if (![width, height].every((v) => Number.isInteger(v) && v > 0))
    invalid("Use a positive integer UV width and height.");
  const warnings: string[] = [];
  if (width * image.height !== height * image.width)
    warnings.push("The PNG and the UV map have different proportions.");
  const groups = new Map((data.groups ?? []).map((g) => [g.uuid, g]));
  const cubes = new Map((data.elements ?? []).map((c) => [c.uuid, c]));
  const names = new Map<string, string>();
  const bones: Bone[] = [];
  const used = new Set(["root"]); // HierarchicalModel reserves this name for the baked root.
  function add(
    name: string,
    origin: Vec,
    angles: Vec,
    parent?: Bone,
    p: Vec = [0, 24, 0],
  ) {
    let key = name;
    for (let i = 2; used.has(key); i++) key = name + "_" + i;
    if (key !== name)
      warnings.push(
        "Reserved or duplicate bone " + name + " exported as " + key + ".",
      );
    used.add(key);
    const bone: Bone = {
      name: key,
      parent: parent?.name,
      pivot: [p[0] - origin[0], p[1] - origin[1], origin[2] - p[2]],
      rotation: rotation(angles),
      cubes: [],
    };
    bones.push(bone);
    return bone;
  }
  function visit(
    entries: (string | Node)[],
    parent?: Bone,
    pivot: Vec = [0, 24, 0],
  ) {
    for (const entry of entries) {
      if (typeof entry !== "string") {
        const group = groups.get(entry.uuid);
        if (!group) invalid("Check the missing group " + entry.uuid + ".");
        if (group.export === false) continue;
        const origin = vec(group.origin ?? zero);
        const bone = add(
          group.name,
          origin,
          vec(group.rotation ?? zero),
          parent,
          pivot,
        );
        names.set(entry.uuid, bone.name);
        visit(entry.children ?? [], bone, origin);
        continue;
      }
      const c = cubes.get(entry);
      if (!c) invalid("Check the missing element " + entry + ".");
      if (c.export === false) continue;
      if (c.type !== "cube" || c.box_uv === false)
        invalid("Use cubes with box UVs.");
      const from = vec(c.from),
        to = vec(c.to);
      const angles = vec(c.rotation ?? zero);
      const split = !parent || angles.some(Boolean);
      const origin = split ? vec(c.origin ?? pivot) : pivot;
      const bone =
        parent && !split
          ? parent
          : add(c.name || "cube", origin, angles, parent, pivot);
      const [u, v] = c.uv_offset ?? [0, 0];
      if (![u, v].every(Number.isInteger))
        invalid("Use integer box UV offsets.");
      bone.cubes.push({
        from: [origin[0] - to[0], origin[1] - to[1], from[2] - origin[2]],
        size: [to[0] - from[0], to[1] - from[1], to[2] - from[2]],
        uv: [u, v],
        mirror: !!c.mirror_uv,
        inflate: num(c.inflate ?? 0),
      });
    }
  }
  visit(data.outliner ?? []);
  if (!bones.some((b) => b.cubes.length))
    invalid("Include at least one exported cube.");
  const clips = (data.animations ?? []).map((c) => motion(c, names, warnings));
  return {
    name: data.name ?? "entity",
    width,
    height,
    texture,
    bones,
    clips,
    warnings,
  };
}
