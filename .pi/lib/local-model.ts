import { readFileSync } from "node:fs";
import { basename, relative, resolve, sep } from "node:path";
import { parseModel } from "../../tools/entity-model/bbmodel.ts";
import { chatLink, pageLink } from "./delivery-links.ts";
import { renderMotion, type Attachment } from "./entity-motion.ts";
import { isWithinDirectory } from "./grid-artist-write-guard.ts";
import { previewModel, type PreviewModel } from "./model-preview.ts";
import { safe } from "./runtime-files.ts";

type LocalPreview = PreviewModel & {
  compare?: string;
  animation?: string;
  time?: number;
  frames?: number;
};

export function staticOnly(params: LocalPreview) {
  if (params.compare !== undefined)
    throw Error("MODEL_COMPARE: Supply two .bbmodel files in the bound mod.");
  if (
    params.animation !== undefined ||
    params.time !== undefined ||
    params.frames !== undefined
  )
    throw Error(
      "MODEL_ANIMATION: Supply a .bbmodel for animation, time or frames.",
    );
}

function readDraft(workspace: string, mod: string, path: string) {
  const input = path.replaceAll("\\", "/");
  if (!/\.bbmodel$/i.test(input))
    throw Error("MODEL_COMPARE: Supply two .bbmodel files in the bound mod.");
  const file = resolve(
    /^(?:\.\/)*your_mods\//i.test(input) ? workspace : mod,
    input,
  );
  if (!isWithinDirectory(mod, file) || !safe(file)?.isFile())
    throw Error(
      "MODEL_PATH: " +
        input +
        ". Choose an existing .bbmodel inside the bound mod.",
    );
  let draft;
  try {
    draft = parseModel(JSON.parse(readFileSync(file, "utf8")));
  } catch (e) {
    const reason = (e as Error).message;
    if (reason.startsWith("MODEL_")) throw e;
    throw Error(
      "MODEL_FORMAT: Check the Blockbench project " + input + ". " + reason,
    );
  }
  const model = relative(workspace, file).split(sep).join("/");
  return { draft, file, model };
}

export function previewLocalModel(
  workspace: string,
  mod: string,
  params: LocalPreview,
  host?: Attachment,
) {
  if (!/\.bbmodel$/i.test(params.input)) {
    staticOnly(params);
    return previewModel(workspace, mod, params);
  }
  const { draft, file, model } = readDraft(workspace, mod, params.input);
  const prior =
    params.compare === undefined
      ? undefined
      : readDraft(workspace, mod, params.compare);
  const { png, view, times, animation } = renderMotion(
    draft,
    params,
    prior?.draft,
    host,
  );
  const label =
    params.name?.trim() || basename(file, ".bbmodel").replaceAll("_", " ");
  const chat = chatLink(model, label);
  const page = pageLink(
    "../" + relative(mod, file).split(sep).join("/"),
    label,
  );
  const clips = draft.clips.map(({ name, length, loop }) => ({
    name,
    length,
    loop,
  }));
  const warnings = [
    ...draft.warnings,
    ...(prior?.draft.warnings.map((w) => prior.model + " " + w) ?? []),
  ];
  const message = [
    (warnings.length ? "WARN" : "PASS") +
      " | " +
      model +
      " | view=" +
      view +
      (params.focus ? " focus=" + params.focus : "") +
      (animation
        ? " | " +
          animation +
          " at " +
          times.map((t) => +t.toFixed(4)).join(", ") +
          " s"
        : " | rest pose"),
    ...(host
      ? [
          `Attachment: ${host.layer} | bone=${host.attachTo} | vanilla default pose`,
          `Texture: ${host.texture} | offset=[${host.offset ?? [0, 0, 0]}] rotation=[${host.rotation ?? [0, 0, 0]}] scale=${host.scale ?? 1}`,
        ]
      : []),
    ...(prior
      ? [
          "Comparison: " +
            prior.model +
            " | " +
            (params.frames
              ? "top: earlier, bottom: current"
              : "left: earlier, right: current"),
        ]
      : []),
    "Clips: " +
      (clips
        .map((c) => c.name + " " + c.length + "s" + (c.loop ? " loop" : ""))
        .join(", ") || "none"),
    "Chat: " + chat,
    "Final Mod Page: " + page,
    ...warnings.map((w) => "NOTE: " + w),
  ].join("\n");
  return {
    png,
    message,
    details: {
      model,
      ...(host
        ? { layer: host.layer, attachTo: host.attachTo, texture: host.texture }
        : {}),
      ...(prior ? { compare: prior.model } : {}),
      view,
      animation,
      times,
      clips,
      warnings,
      chat,
      page,
    },
  };
}
