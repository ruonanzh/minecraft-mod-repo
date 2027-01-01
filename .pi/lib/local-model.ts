import { readFileSync } from "node:fs";
import { basename, relative, resolve, sep } from "node:path";
import { parseModel } from "../../tools/entity-model/bbmodel.ts";
import { chatLink, pageLink } from "./delivery-links.ts";
import { renderMotion } from "./entity-motion.ts";
import { isWithinDirectory } from "./grid-artist-write-guard.ts";
import { previewModel, type PreviewModel } from "./model-preview.ts";
import { safe } from "./runtime-files.ts";

type LocalPreview = PreviewModel & {
  animation?: string;
  time?: number;
  frames?: number;
};

export function staticOnly(params: LocalPreview) {
  if (
    params.animation !== undefined ||
    params.time !== undefined ||
    params.frames !== undefined
  )
    throw Error(
      "MODEL_ANIMATION: Supply a .bbmodel for animation, time or frames.",
    );
}

export function previewLocalModel(
  workspace: string,
  mod: string,
  params: LocalPreview,
) {
  const input = params.input.replaceAll("\\", "/");
  if (!/\.bbmodel$/i.test(input)) {
    staticOnly(params);
    return previewModel(workspace, mod, params);
  }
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
  const { png, view, times, animation } = renderMotion(draft, params);
  const model = relative(workspace, file).split(sep).join("/");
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
  const { warnings } = draft;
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
    details: { model, view, animation, times, clips, warnings, chat, page },
  };
}
