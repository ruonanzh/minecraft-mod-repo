import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { preview } from "../lib/art.ts";
export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "preview_art",
    label: "Preview art",
    description:
      "Preview a PNG or .sprite grid from the bound mod. Paths can be relative to the bound mod or the workspace root. Optional out writes the original grid pixels to a PNG.",
    promptSnippet:
      "Inspect pixels, inventory scale, tiling or a cube without creating a card.",
    promptGuidelines: [
      "`preview_art` defaults to zoom. Inventory and cube views simulate appearance. The scale changes only the preview. In Code Mode, use image(result.image) to show the preview and text(result.message) for its status. Do not print the whole result.",
    ],
    outputSchema: Type.Object({
      message: Type.String(),
      image: Type.Object({
        type: Type.Literal("image"),
        data: Type.String(),
        mimeType: Type.Literal("image/png"),
      }),
    }),
    parameters: Type.Object({
      input: Type.String(),
      view: Type.Optional(
        Type.Union([
          Type.Literal("original"),
          Type.Literal("zoom"),
          Type.Literal("inventory"),
          Type.Literal("tile"),
          Type.Literal("cube"),
        ]),
      ),
      sprite: Type.Optional(
        Type.String({
          description: "Sprite name for a grid with multiple sprites.",
        }),
      ),
      scale: Type.Optional(Type.Integer({ minimum: 1 })),
      out: Type.Optional(
        Type.String({
          description: "Create or replace this PNG from the grid.",
        }),
      ),
      top: Type.Optional(
        Type.String({ description: "Cube top PNG. Defaults to input." }),
      ),
      right: Type.Optional(
        Type.String({ description: "Cube right face PNG. Defaults to input." }),
      ),
    }),
    async execute(_id, p, _s, _u, ctx) {
      const { data, ...details } = await preview(ctx, p);
      const message =
        `PASS: ${details.input} ${details.width}x${details.height} view=${details.view}` +
        (details.out ? " exported=" + details.out : "");
      const image = {
        type: "image" as const,
        data,
        mimeType: "image/png" as const,
      };
      return {
        content: [{ type: "text" as const, text: message }, image],
        structuredContent: { message, image },
        details,
      };
    },
  });
}
