import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { basename } from "node:path";
import { chatLink, pageLink } from "../lib/delivery-links.ts";
import { render } from "../../tools/art-card/render.ts";
export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "render_art_card",
    label: "Render art card",
    description:
      "Create or update a player feedback card for one PNG in the bound mod. The card embeds the current and previous images.",
    promptSnippet:
      "Deliver an item, block or entity texture preview under .preview/art-<id>.modpage.html.",
    promptGuidelines: [
      "`render_art_card` updates the same path for a stable id. Pending feedback blocks replacement unless consumeFeedback is true.",
    ],
    parameters: Type.Object({
      id: Type.String({
        pattern: "^[a-z0-9_-]{1,80}$",
        description: "Stable asset ID.",
      }),
      input: Type.String({
        description: "PNG path relative to the bound mod or workspace root.",
      }),
      name: Type.String({
        description: "Asset title in the player's language.",
      }),
      kind: Type.Union(
        [Type.Literal("item"), Type.Literal("block"), Type.Literal("entity")],
        {
          description:
            "Entity cards show the flat texture and its previous version when available. Set entity to include a static model preview.",
        },
      ),
      entity: Type.Optional(
        Type.String({
          description:
            "Optional vanilla model ID or layer for an entity card. The layer defaults to main.",
        }),
      ),
      lang: Type.Optional(
        Type.Union([
          Type.Literal("en-US"),
          Type.Literal("zh-CN"),
          Type.Literal("zh-TW"),
        ]),
      ),
      note: Type.Optional(
        Type.String({
          description: "Player-facing description or change summary.",
        }),
      ),
      top: Type.Optional(
        Type.String({
          description:
            "Optional cube top PNG relative to the bound mod or workspace root.",
        }),
      ),
      right: Type.Optional(
        Type.String({
          description:
            "Optional cube right face PNG relative to the bound mod or workspace root.",
        }),
      ),
      consumeFeedback: Type.Optional(
        Type.Boolean({
          description:
            "Remove saved feedback that the revision already addresses.",
        }),
      ),
    }),
    async execute(_id, p, _s, _u, ctx) {
      const details = await render(ctx, p, _s);
      const [open, label] =
        p.lang === "zh-TW"
          ? ["開啟", p.name + "設計卡"]
          : p.lang === "zh-CN"
            ? ["打开", p.name + "设计卡"]
            : ["Open ", p.name + " design card"];
      const text = [
        (details.warning ? "PARTIAL: Flat card only. " : "PASS: ") +
          details.path +
          " " +
          details.width +
          "x" +
          details.height,
        "Show the finished image and its Art Card together in chat.",
        "!" + chatLink(details.input, p.name),
        "",
        chatLink(details.path, open + label),
        "",
        "Final Mod Page: " + pageLink(basename(details.path), label),
        ...(details.warning
          ? [details.warning.replace(/^(?:PARTIAL|FAIL): /, "")]
          : []),
      ].join("\n");
      return {
        content: [{ type: "text" as const, text }],
        details,
      };
    },
  });
}
