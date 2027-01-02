import type { Clip, Model } from "../../tools/entity-model/bbmodel.ts";
import {
  attachmentPose,
  samplePose,
  type Mount,
  type Surface,
} from "../../tools/entity-model/pose.ts";
import type { EntityBone } from "./entity-layers.ts";
import type { EntityLayers } from "./entity-layers.ts";
import { entityPixels } from "./entity-geometry.ts";
import { staticTexture, views } from "./model-preview.ts";
import { encodePng } from "./png.ts";
import { previewUnit } from "./art-views.ts";

type Layer = EntityLayers[string];
export { samplePose };

export type Attachment = Mount & {
  layer: string;
  bones: EntityBone[];
  cubes: Layer;
  texture: string;
  bytes: Buffer;
};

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
  groups: { poses: Layer[]; texture: Surface }[],
  view: (typeof views)[number],
  focus?: string,
) {
  const count = groups[0].poses.length;
  // For one instant put both poses side by side. Otherwise stack the strips.
  const single = count === 1;
  const columns = single ? groups.length : Math.min(4, count);
  const groupRows = Math.ceil(count / columns);
  const rows = single ? 1 : groupRows * groups.length;
  const side = (view === "four" ? previewUnit * 2 : 384) * (single ? 2 : 1);
  const width = columns * side,
    height = rows * side;
  const sheet = { width, height, rgba: Buffer.alloc(4 * width * height) };
  const sequence = groups.flatMap((group) => group.poses);
  groups.forEach(({ poses, texture }, group) => {
    poses.forEach((cubes, i) => {
      const frame = entityPixels(cubes, texture, view, focus, sequence);
      const row = single
        ? 0
        : (group * groupRows + Math.floor(i / columns)) * side;
      const col = (single ? group : i % columns) * side;
      for (let y = 0; y < side; y++) {
        const dest = 4 * ((row + y) * width + col);
        if (single) {
          frame.rgba.copy(sheet.rgba, dest, 4 * y * side, 4 * (y + 1) * side);
          continue;
        }
        // Sequences use half-size views with nearest-neighbor sampling.
        for (let x = 0; x < side; x++) {
          const src = 4 * ((2 * y + 1) * frame.width + 2 * x + 1);
          sheet.rgba.writeUInt32LE(frame.rgba.readUInt32LE(src), dest + 4 * x);
        }
      }
    });
  });
  return sheet;
}

export function renderMotion(
  model: Model,
  opts: Options = {},
  compare?: Model,
  host?: Attachment,
) {
  const clip = chooseClip(model, opts);
  const { frames, focus } = opts;
  const view = views.find(
    (v) => v === (opts.view ?? (frames ? "perspective" : "four")),
  );
  if (!view) throw Error("MODEL_VIEW: Choose " + views.join(", ") + ".");
  const times =
    frames && clip
      ? Array.from(
          { length: frames },
          (_, i) => (clip.length * i) / (clip.loop ? frames : frames - 1),
        )
      : [opts.time ?? 0];
  const parent = host && attachmentPose(host.bones, host);
  const skin = host && staticTexture(host.bytes);
  const group = (source: Model, animation?: Clip) => {
    const texture = staticTexture(source.texture);
    const poses = times.map((time) => {
      const draft = samplePose(source, animation, time, parent);
      return host ? host.cubes.concat(draft) : draft;
    });
    // A shared depth buffer keeps hidden surfaces hidden at the join.
    return {
      poses,
      texture:
        host && skin
          ? poses[0].map((_, i) => (i < host.cubes.length ? skin : texture))
          : texture,
    };
  };
  const current = group(model, clip);
  const groups = [current];
  if (compare)
    groups.unshift(
      group(compare, chooseClip(compare, { animation: clip?.name })),
    );
  const image =
    frames || compare
      ? strip(groups, view, focus)
      : entityPixels(current.poses[0], current.texture, view, focus);
  const png = encodePng(image, { opaque: true, background: "#eff2e9" });
  return { png, times, view, animation: clip?.name };
}
