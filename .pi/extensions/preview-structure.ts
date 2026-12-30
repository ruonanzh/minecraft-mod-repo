import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { siteParameters } from "../lib/structure-options.ts";
import { previewStructure } from "../lib/structure-preview.ts";

const xyz = (description: string) =>
  Type.Optional(
    Type.Array(Type.Number(), { minItems: 3, maxItems: 3, description }),
  );
export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "preview_structure",
    label: "Preview structure",
    description:
      "Preview a Minecraft structure NBT as an image. Choose a camera, target or lighting. Optionally save the PNG. Use terrain and at to preview the building at world coordinates. Rotation uses clockwise quarter turns.",
    promptSnippet: "Render an NBT building directly as a PNG with Lodestone.",
    promptGuidelines: [
      "`preview_structure` frames the building automatically. In Code Mode, use text(result.message) and, when present, image(result.image).",
    ],
    parameters: Type.Object({
      ...siteParameters,
      input: Type.String({
        description:
          "Structure NBT path relative to the bound mod or workspace root.",
      }),
      camera: xyz(
        "Optional. Camera position [x, y, z] in structure blocks. Defaults to a fitted view.",
      ),
      target: xyz(
        "Optional. Look at [x, y, z] in structure blocks. Defaults to the structure center.",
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
