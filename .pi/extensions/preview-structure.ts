import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { paletteParameter, siteParameters } from "../lib/structure-options.ts";
import { previewStructure, registerPreviewCleanup } from "../lib/structure-preview.ts";

const xyz = (description: string) =>
  Type.Optional(
    Type.Array(Type.Number(), { minItems: 3, maxItems: 3, description }),
  );
export default function (pi: ExtensionAPI) {
  registerPreviewCleanup(pi);
  pi.registerTool({
    name: "preview_structure",
    label: "Preview structure",
    description:
      "Preview a Minecraft structure NBT as an image. Choose a camera, target or lighting. Hide selected blocks to see interiors. Optionally save the PNG. Use terrain and at to preview the building at world coordinates. Rotation uses clockwise quarter turns.",
    promptSnippet: "Render an NBT building directly as a PNG with Lodestone.",
    promptGuidelines: [
      'On a terrain snapshot, preview_structure frames the building and avoids obstructions where possible. Use view: "overview" for the full site.',
      "For preview_structure, set out to keep the PNG. Repeating the same view with out can reuse a recent render.",
      "For preview_structure in Code Mode, use text(result.message) and, when present, image(result.image).",
      "For parallel preview_structure calls, use image(result.image) for each returned image. See docs/structure/structure.md for examples.",
      "With terrain, preview_structure returns result.stats and result.changes. Each change has a world pos and before and after block states. Filter changes in Code Mode.",
    ],
    parameters: Type.Object({
      palette: paletteParameter,
      ...siteParameters,
      input: Type.String({
        description:
          "Structure NBT path relative to the bound mod or workspace root.",
      }),
      hide: Type.Optional(
        Type.Array(Type.Object({
          from: Type.Array(Type.Integer(), { minItems: 3, maxItems: 3 }),
          to: Type.Array(Type.Integer(), { minItems: 3, maxItems: 3 }),
        }), {
          description: "Hide boxes in this preview only. Use inclusive local from and to corners in the structure or terrain snapshot.",
        }),
      ),
      view: Type.Optional(
        Type.Union([Type.Literal("building"), Type.Literal("overview")], {
          description: "Optional. Frame the building by default or show the entire terrain snapshot with overview.",
        }),
      ),
      camera: xyz(
        "Optional. Local [x, y, z] in the snapshot or structure. The preview may adjust an obstructed camera on terrain.",
      ),
      target: xyz(
        "Optional. Look at local [x, y, z] in the snapshot or structure. Defaults to the center of the selected view.",
      ),
      lighting: Type.Optional(
        Type.Union([Type.Literal("day"), Type.Literal("night")], {
          description: "Optional. Defaults to day.",
        }),
      ),
      out: Type.Optional(
        Type.String({
          description:
            "Optional. PNG path relative to the bound mod or workspace root. Defaults to no file.",
        }),
      ),
    }),
    outputSchema: Type.Object({
      message: Type.String(),
      stats: Type.Optional(Type.Object({
        size: Type.Array(Type.Integer()),
        placed: Type.Integer(),
        replaced: Type.Integer(),
        filled: Type.Integer(),
        cleared: Type.Integer(),
        unchanged: Type.Integer(),
        outside: Type.Integer(),
        containers: Type.Integer(),
        materials: Type.Record(Type.String(), Type.Integer()),
      })),
      changes: Type.Optional(Type.Array(Type.Object({
        pos: Type.Array(Type.Integer()),
        before: Type.String(),
        after: Type.String(),
      }))),
      image: Type.Optional(
        Type.Object({
          type: Type.Literal("image"),
          data: Type.String(),
          mimeType: Type.Literal("image/png"),
        }),
      ),
    }),
    async execute(_id, p, s, _u, ctx) {
      return previewStructure(ctx, p, s);
    },
  });
}
