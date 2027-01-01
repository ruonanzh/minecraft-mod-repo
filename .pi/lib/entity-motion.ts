import type {
  Clip,
  Cube,
  Model,
  Track,
  Vec,
} from "../../tools/entity-model/bbmodel.ts";
import { boxUV } from "../../tools/entity-model/box-uv.ts";
import type { EntityLayers } from "./entity-layers.ts";
import { entityPixels } from "./entity-geometry.ts";
import { staticTexture, views } from "./model-preview.ts";
import { encodePng } from "./png.ts";
import { previewUnit } from "./art-views.ts";

type Layer = EntityLayers[string];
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
  bone: Model["bones"][number],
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
  model: Model,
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

export function samplePose(model: Model, clip?: Clip, seconds = 0): Layer {
  const time = clip?.loop ? seconds % clip.length : seconds;
  const parts = new Map<string, Pose>();
  const cubes: Layer = [];
  for (const bone of model.bones) {
    const part = pose(
      bone,
      bone.parent ? parts.get(bone.parent) : undefined,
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

type Options = {
  animation?: string;
  time?: number;
  frames?: number;
  view?: string;
  focus?: string;
};
function chooseClip(model: Model, { animation, time, frames }: Options) {
  if (
    frames !== undefined &&
    (!Number.isInteger(frames) || frames < 2 || frames > 8)
  )
    throw Error("MODEL_FRAMES: Use an integer from 2 to 8.");
  if (time !== undefined && (!Number.isFinite(time) || time < 0))
    throw Error("MODEL_TIME: Supply a nonnegative time in seconds.");
  if (time !== undefined && frames !== undefined)
    throw Error("MODEL_TIME: Choose time or frames, not both.");
  if (animation === undefined) {
    if (time === undefined && frames === undefined) return;
    if (model.clips.length === 1) return model.clips[0];
  }
  const clip = model.clips.find((c) => c.name === animation);
  const missing =
    animation === undefined
      ? ""
      : "Unknown animation " + JSON.stringify(animation) + ". ";
  if (!clip)
    throw Error(
      "MODEL_ANIMATION: " +
        missing +
        (model.clips.length
          ? "Choose an animation from " +
            model.clips
              .map((c) => c.name)
              .slice(0, 12)
              .join(", ") +
            "."
          : "No animations. Omit animation, time and frames to see the rest pose."),
    );
  return clip;
}

function strip(
  poses: Layer[],
  texture: ReturnType<typeof staticTexture>,
  view: (typeof views)[number],
  focus?: string,
) {
  const columns = Math.min(4, poses.length);
  const side = view === "four" ? previewUnit * 2 : 384;
  const width = columns * side,
    height = Math.ceil(poses.length / columns) * side;
  const sheet = { width, height, rgba: Buffer.alloc(4 * width * height) };
  poses.forEach((cubes, i) => {
    const frame = entityPixels(cubes, texture, view, focus, poses);
    const row = Math.floor(i / columns) * side,
      col = (i % columns) * side;
    // Copy at half the normal preview size with nearest-neighbor sampling.
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        const src = 4 * ((2 * y + 1) * frame.width + 2 * x + 1);
        sheet.rgba.writeUInt32LE(
          frame.rgba.readUInt32LE(src),
          4 * ((row + y) * width + col + x),
        );
      }
  });
  return sheet;
}

export function renderMotion(model: Model, opts: Options = {}) {
  const clip = chooseClip(model, opts);
  const { frames, focus } = opts;
  const view = views.find(
    (v) => v === (opts.view ?? (frames ? "perspective" : "four")),
  );
  if (!view) throw Error("MODEL_VIEW: Choose " + views.join(", ") + ".");
  const texture = staticTexture(model.texture);
  const times =
    frames && clip
      ? Array.from(
          { length: frames },
          (_, i) => (clip.length * i) / (clip.loop ? frames : frames - 1),
        )
      : [opts.time ?? 0];
  const poses = times.map((time) => samplePose(model, clip, time));
  const image = frames
    ? strip(poses, texture, view, focus)
    : entityPixels(poses[0], texture, view, focus);
  const png = encodePng(image, { opaque: true, background: "#eff2e9" });
  return { png, times, view, animation: clip?.name };
}
