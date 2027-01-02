import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { readFile } from "node:fs/promises";
import { artDirectory, artFiles, replaceArt } from "../lib/art.ts";
import { vanillaAssets } from "../lib/asset-index.ts";
import { entityModel, entitySkin } from "../lib/entity-model.ts";
import { renderEntityModel } from "../lib/entity-geometry.ts";
import { decodePng } from "../lib/png.ts";
import { views } from "../lib/model-preview.ts";
import { previewLocalModel, staticOnly } from "../lib/local-model.ts";

const xyz = (description: string) =>
  Type.Optional(
    Type.Array(Type.Number(), { minItems: 3, maxItems: 3, description }),
  );

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "preview_model",
    label: "Preview model",
    description:
      "Preview a static Java model from the bound mod. With entity, preview a local PNG on a vanilla model layer in its default pose. Use entity and attachTo to preview a .bbmodel on a vanilla bone. Preview a Blockbench entity model at rest, at a time in seconds or across one animation. Show four views or a single view, including the bottom. Set out to save the same PNG that the tool returns. Use focus to center and enlarge matching parts. Compare two .bbmodel files with the same framing.",
    promptSnippet:
      "Render a model JSON, a PNG on a vanilla entity model, a bone attachment or an animated .bbmodel. Return source links for editable models.",
    promptGuidelines: [
      "`preview_model` defaults to four views for one pose. In Code Mode, use text(result.message) and, when present, image(result.image).",
      "For `preview_model` with a .bbmodel, omit animation to see the rest pose and clip names. Choose time for one pose or frames for a sequence.",
      "For `preview_model`, compare uses the same view and times for both models. For measurements, see poseBounds in docs/entities/models.md.",
      "For `preview_model`, use a bone path from `find_game_asset` with `entity_model`. The attachment uses the vanilla default pose.",
      "For `preview_model`, use `out` to save a preview for reuse. The image stays in the result.",
    ],
    parameters: Type.Object({
      input: Type.String({
        description:
          "Model JSON, .bbmodel or, with entity, PNG path relative to the bound mod or workspace root.",
      }),
      compare: Type.Optional(
        Type.String({
          description:
            "Optional. Earlier .bbmodel path in the bound mod. The earlier model appears first.",
        }),
      ),
      out: Type.Optional(
        Type.String({
          description:
            "Optional. PNG path relative to the bound mod or workspace root.",
        }),
      ),
      entity: Type.Optional(
        Type.String({
          description:
            "Optional. Vanilla model ID or layer for a PNG or a .bbmodel attachment. The layer defaults to main.",
        }),
      ),
      attachTo: Type.Optional(
        Type.String({
          description:
            "Optional. Full vanilla bone path for the .bbmodel attachment.",
        }),
      ),
      offset: xyz(
        "Optional. Local XYZ offset from the bone pivot in model units. Y points down. Defaults to [0,0,0].",
      ),
      rotation: xyz(
        "Optional. Local XYZ rotation of the attachment in degrees. Defaults to [0,0,0].",
      ),
      scale: Type.Optional(
        Type.Number({
          exclusiveMinimum: 0,
          description: "Optional. Uniform attachment scale. Defaults to 1.",
        }),
      ),
      texture: Type.Optional(
        Type.String({
          description:
            "Optional. Vanilla host texture key for an attachment. Defaults to the layer texture.",
        }),
      ),
      animation: Type.Optional(
        Type.String({
          description:
            "Optional. Exact .bbmodel clip name. Required for time or frames if the project has multiple clips.",
        }),
      ),
      time: Type.Optional(
        Type.Number({
          minimum: 0,
          description:
            "Optional. Seconds into a clip. Defaults to 0 for a named clip. Omit with frames.",
        }),
      ),
      frames: Type.Optional(
        Type.Integer({
          minimum: 2,
          maximum: 8,
          description:
            "Optional. Sample 2 to 8 poses at one camera angle. Defaults to perspective for sequences. Omit with time.",
        }),
      ),
      view: Type.Optional(Type.Union(views.map((v) => Type.Literal(v)))),
      focus: Type.Optional(
        Type.String({
          description:
            "Case-insensitive part name fragment. Frame all matches together and keep surrounding geometry visible.",
        }),
      ),
      name: Type.Optional(
        Type.String({
          description:
            "Localized model label for chat and Final Mod Page links.",
        }),
      ),
    }),
    outputSchema: Type.Object({
      message: Type.String(),
      out: Type.Optional(Type.String()),
      image: Type.Optional(
        Type.Object({
          type: Type.Literal("image"),
          data: Type.String(),
          mimeType: Type.Literal("image/png"),
        }),
      ),
    }),
    async execute(_id, p, signal, _u, ctx) {
      let sourceTexture: string | undefined;
      const preview = async () => {
        const draft = /\.bbmodel$/i.test(p.input);
        const mounting =
          (draft && p.entity !== undefined) ||
          [p.attachTo, p.offset, p.rotation, p.scale, p.texture].some(
            (v) => v !== undefined,
          );
        if (mounting && (!draft || p.entity === undefined || !p.attachTo))
          throw Error(
            "MODEL_INPUT: Supply entity and attachTo with a .bbmodel for an attachment.",
          );
        if (p.entity === undefined || draft) {
          const { workspace, mod } = await artDirectory(
            ctx,
            "Model previews require a mod session.",
          );
          if (p.entity !== undefined && p.attachTo) {
            const model = await entityModel(workspace, p.entity, signal, true);
            if (model.status !== "PASS")
              return { details: model, message: model.message };
            const { layer, cubes, bones = [] } = model;
            const skin = entitySkin(
              vanillaAssets(workspace),
              layer,
              bones,
              p.texture,
            );
            if (skin.status !== "PASS")
              return { details: skin, message: skin.message };
            return previewLocalModel(workspace, mod, p, {
              layer,
              cubes,
              bones,
              texture: skin.selected,
              bytes: skin.bytes,
              attachTo: p.attachTo,
              offset: p.offset,
              rotation: p.rotation,
              scale: p.scale,
            });
          }
          return previewLocalModel(workspace, mod, p);
        }
        staticOnly(p);
        const files = await artFiles(ctx);
        const { bytes, input } = await files.access(
          "input",
          p.input,
          async (file) => {
            const bytes = await readFile(file);
            decodePng(bytes);
            return { bytes, input: files.display(file) };
          },
        );
        sourceTexture = input;
        const model = await entityModel(files.workspace, p.entity, signal);
        if (model.status !== "PASS")
          return { details: model, message: model.message };
        const view = p.view ?? "four";
        const png = renderEntityModel(model.cubes, bytes, view, p.focus);
        const details = { input, layer: model.layer, view, focus: p.focus };
        const message =
          "PASS | " +
          input +
          " | " +
          model.layer +
          " | default pose | view=" +
          view +
          (p.focus ? " focus=" + p.focus : "");
        return { png, details, message };
      };
      const { png, details, message: summary } = await preview();
      let out: string | undefined;
      if (png && p.out !== undefined) {
        const files = await artFiles(ctx);
        out = await files.access("out", p.out, async (target) => {
          const name = files.display(target);
          if (name.toLowerCase() === sourceTexture?.toLowerCase())
            throw Error(
              "ART_PATH: Choose an output PNG different from the input texture.",
            );
          await replaceArt(target, png);
          return name;
        });
      }
      const message = out ? summary + "\nSaved PNG: " + out : summary;
      const image = png && {
        type: "image" as const,
        data: png.toString("base64"),
        mimeType: "image/png" as const,
      };
      return {
        content: [
          { type: "text" as const, text: message },
          ...(image ? [image] : []),
        ],
        structuredContent: {
          message,
          ...(image ? { image } : {}),
          ...(out ? { out } : {}),
        },
        details: out ? { ...details, out } : details,
      };
    },
  });
}
