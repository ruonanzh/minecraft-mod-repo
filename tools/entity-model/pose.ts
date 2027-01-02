import type { Clip, Cube, Model, Track, Vec } from "./model-source.ts";
import { boxUV } from "./box-uv.ts";
import type { EntityBone, EntityLayers } from "../../.pi/lib/entity-layers.ts";
export { readModel } from "./model-source.ts";

type Layer = EntityLayers[string];
type Shape = Pick<Model, "width" | "height" | "bones">;
type Pose = { path: string; transform: (point: Vec) => Vec };

// As in KeyframeAnimations, the destination key controls interpolation.
function sample({ keyframes: keys }: Track, time: number): Vec {
  const last = keys.length - 1;
  const end = keys.findIndex((k) => time <= k.timestamp);
  if (end < 0) return keys[last].target;
  if (end === 0) return keys[0].target;
  const a = keys[end - 1],
    b = keys[end];
  const t = (time - a.timestamp) / (b.timestamp - a.timestamp);
  function component(i: number) {
    const x = a.target[i],
      y = b.target[i];
    if (b.interpolation === "minecraft:linear") return x + (y - x) * t;
    const p = keys[Math.max(0, end - 2)].target[i];
    const q = keys[Math.min(last, end + 1)].target[i];
    return (
      x +
      0.5 *
        t *
        (y - p + t * (2 * p - 5 * x + 4 * y - q + t * (3 * x - 3 * y + q - p)))
    );
  }
  return [component(0), component(1), component(2)];
}

function pose(
  bone: Pick<EntityBone, "name" | "pivot" | "rotation">,
  parent: Pose | undefined,
  tracks: Track[],
  time: number,
): Pose {
  const offset = [...bone.pivot],
    angles = [...bone.rotation];
  let scale: Vec = [1, 1, 1];
  for (const track of tracks) {
    if (track.bone !== bone.name) continue;
    const value = sample(track, time);
    if (track.target === "minecraft:scale") scale = value;
    if (track.target === "minecraft:rotation")
      for (let i = 0; i < 3; i++) angles[i] += value[i];
    if (track.target === "minecraft:position") {
      offset[0] += value[0];
      offset[1] -= value[1];
      offset[2] += value[2];
    }
  }
  // ModelPart applies T * Rz * Ry * Rx * S in the parent space.
  const radians = angles.map((a) => (a * Math.PI) / 180);
  const [cx, cy, cz] = radians.map(Math.cos);
  const [sx, sy, sz] = radians.map(Math.sin);
  return {
    path: (parent?.path ?? "") + "/" + bone.name,
    transform(point) {
      const [x, y, z] = point.map((v, i) => v * scale[i]);
      const ry = y * cx - z * sx,
        rz = y * sx + z * cx;
      const rx = x * cy + rz * sy;
      const p: Vec = [
        rx * cz - ry * sz + offset[0],
        rx * sz + ry * cz + offset[1],
        rz * cy - x * sy + offset[2],
      ];
      return parent ? parent.transform(p) : p;
    },
  };
}

// Derive normals from the transformed face so lighting follows parent scales.
function normal([a, b, c]: Vec[]) {
  const [x, y, z] = b.map((v, i) => v - a[i]);
  const [u, v, w] = c.map((n, i) => n - a[i]);
  const n = [y * w - z * v, z * u - x * w, x * v - y * u];
  const len = Math.hypot(...n) || 1;
  return n.map((value) => value / len);
}

// Match the six faces, winding and box UV layout of ModelPart.Cube.
function vertices(
  { from, size, uv, inflate, mirror }: Cube,
  pose: Pose,
  model: Shape,
) {
  const [w, h, d] = size,
    [u, v] = uv;
  const lo = from.map((n) => n - inflate);
  const hi = from.map((n, i) => n + size[i] + inflate);
  if (mirror) [lo[0], hi[0]] = [hi[0], lo[0]];
  const corners = Array.from({ length: 8 }, (_, i) =>
    pose.transform([
      (i & 1 ? hi : lo)[0],
      (i & 2 ? hi : lo)[1],
      (i & 4 ? hi : lo)[2],
    ]),
  );
  const result: number[][] = [];
  function face(
    indices: number[],
    left: number,
    top: number,
    right: number,
    bottom: number,
  ) {
    const points = indices.map((i) => corners[i]);
    const n = normal(mirror ? [...points].reverse() : points);
    for (let i = 0; i < 4; i++) {
      const k = mirror ? 3 - i : i;
      result.push([
        ...points[k],
        (u + (k === 0 || k === 3 ? right : left)) / model.width,
        (v + (k < 2 ? top : bottom)) / model.height,
        ...n,
      ]);
    }
  }
  const regions = boxUV(w, h, d);
  face([5, 4, 0, 1], ...regions.top);
  face([3, 2, 6, 7], ...regions.bottom);
  face([0, 4, 6, 2], ...regions.left);
  face([1, 0, 2, 3], ...regions.front);
  face([5, 1, 3, 7], ...regions.right);
  face([4, 5, 7, 6], ...regions.back);
  return result;
}

export type Mount = {
  attachTo: string;
  offset?: number[];
  rotation?: number[];
  scale?: number;
};

// The client returns baked host vertices. Only the attachment needs the
// transform of the selected bone and its parents, including empty joints.
export function attachmentPose(bones: EntityBone[], mount: Mount): Pose {
  const byPath = new Map(bones.map((b) => [b.path, b]));
  function world(path: string): Pose {
    const bone = byPath.get(path);
    if (!bone)
      throw Error(
        "MODEL_BONE: Unknown bone " +
          JSON.stringify(path) +
          ". Use a path from entity_model. Available: " +
          bones
            .slice(0, 16)
            .map((b) => b.path)
            .join(", "),
      );
    return pose(bone, bone.parent ? world(bone.parent) : undefined, [], 0);
  }
  function xyz(key: "offset" | "rotation"): Vec {
    const v = mount[key] ?? [0, 0, 0];
    if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite))
      throw Error(
        "MODEL_ATTACHMENT: Supply three finite XYZ numbers for " + key + ".",
      );
    return [v[0], v[1], v[2]];
  }
  const scale = mount.scale ?? 1;
  if (!Number.isFinite(scale) || scale <= 0)
    throw Error("MODEL_ATTACHMENT: Supply a positive scale.");
  const frame = pose(
    { name: "attachment", pivot: xyz("offset"), rotation: xyz("rotation") },
    world(mount.attachTo),
    [],
    0,
  );
  return {
    path: "/attachment",
    // The Blockbench origin is (0,24,0) after conversion to ModelPart space.
    transform: ([x, y, z]) =>
      frame.transform([x * scale, (y - 24) * scale, z * scale]),
  };
}

export function samplePose(
  model: Shape,
  clip?: Clip,
  seconds = 0,
  parent?: Pose,
): Layer {
  const time = clip?.loop ? seconds % clip.length : seconds;
  const parts = new Map<string, Pose>();
  const cubes: Layer = [];
  for (const bone of model.bones) {
    const part = pose(
      bone,
      bone.parent ? parts.get(bone.parent) : parent,
      clip?.animations ?? [],
      time,
    );
    parts.set(bone.name, part);
    bone.cubes.forEach((cube, i) =>
      cubes.push([part.path, i, vertices(cube, part, model)]),
    );
  }
  return cubes;
}

// Match a whole path or one exact bone name, including its descendants.
// Coordinates are in model units (16 per block). Native Y points down,
// so the lowest point is max[1] and the reference ground plane is Y = 24.
export function poseBounds(pose: Layer, part: string) {
  const min: Vec = [Infinity, Infinity, Infinity];
  const max: Vec = [-Infinity, -Infinity, -Infinity];
  let cubes = 0;
  for (const [path, , vertices] of pose) {
    const matches = part.startsWith("/")
      ? part === "/" || path === part || path.startsWith(part + "/")
      : part && path.split("/").includes(part);
    if (!matches) continue;
    cubes++;
    for (const v of vertices)
      for (let axis = 0; axis < 3; axis++) {
        min[axis] = Math.min(min[axis], v[axis]);
        max[axis] = Math.max(max[axis], v[axis]);
      }
  }
  if (!cubes) return;
  const center = min.map((lo, i) => (lo + max[i]) / 2) as Vec;
  return { min, max, center, groundHeight: 24 - max[1], cubes };
}

// A guide can assign an unlit color to each face, including overlapping UVs.
export type Texture = {
  w: number;
  h: number;
  p: Uint8Array | Uint8ClampedArray;
  crop?: { x: number; y: number; width: number; height: number };
};

export type Surface =
  Texture | Texture[] | ((part: number, face: number) => Texture);

export function entityMesh(cubes: Layer, source: Surface) {
  const quads = [];
  const positions = [],
    uvs = [];
  for (const [elementIndex, [path, , vertices]] of cubes.entries()) {
    for (let j = 0; j < vertices.length; j += 4) {
      const [, , , , , nx, ny, nz] = vertices[j];
      const shade =
        1 +
        Math.max(0, -ny) * 0.13 -
        Math.max(0, ny) * 0.39 -
        Math.abs(nx) * 0.18 -
        Math.max(0, nz) * 0.07;
      const flat = typeof source === "function";
      const tex = flat
        ? source(elementIndex, j / 4)
        : Array.isArray(source)
          ? source[elementIndex]
          : source;
      quads.push({
        tex,
        elementIndex,
        face: path,
        shade: flat ? 1 : shade,
      });
      // Match the block renderer's winding, upward Y axis and UV origin.
      for (const k of [0, 3, 2, 1]) {
        const [x, y, z, u, v] = vertices[j + k];
        positions.push(8 - x, 24 - y, 8 + z);
        const crop = tex.crop;
        if (crop) {
          uvs.push(
            (u * crop.width - crop.x) / tex.w,
            1 - (v * crop.height - crop.y) / tex.h,
          );
        } else uvs.push(u, 1 - v);
      }
    }
  }
  return { positions, uvs, quads };
}
