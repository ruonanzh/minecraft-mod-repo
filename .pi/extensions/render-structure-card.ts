import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { structureCard } from "../lib/structure.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "render_structure_card",
    label: "Render structure card",
    description:
      "Create or update an interactive 3D structure card in the bound mod. Return links to the card and NBT.",
    promptSnippet:
      "Write a 3D building preview under .preview/ for player feedback.",
    promptGuidelines: [
      "`render_structure_card` updates the same page for each NBT path and preserves saved comments.",
    ],
    parameters: Type.Object({
      input: Type.String({
        description:
          "Structure NBT path relative to the bound mod or workspace root.",
      }),
      name: Type.String({
        description: "Building title in the player's language.",
      }),
      lang: Type.Optional(
        Type.Union(
          [Type.Literal("en-US"), Type.Literal("zh-CN"), Type.Literal("zh-TW")],
          {
            description:
              "Optional. Language for the controls. Defaults to en-US.",
          },
        ),
      ),
    }),
    async execute(_id, p, _s, _u, ctx) {
      return structureCard(ctx, p);
    },
  });
}
