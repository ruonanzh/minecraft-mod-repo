import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { inspectBlockStates } from "../lib/inspect-block-states.ts";
import { inspectLocal, paging } from "../lib/inspect-local.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_game_data",
    label: "Inspect Game Data",
    description:
      "Search and read game resources, look up translations and inspect vanilla block properties.",
    promptSnippet:
      "Check recipes, loot tables, world generation data, translations and vanilla block properties.",
    promptGuidelines: [
      "For inspect_game_data, search takes a resource path fragment. Use read with an exact JAR entry path. Binary entries report their size.",
      "For inspect_game_data, translate takes a language key or text.",
      "For inspect_game_data, block_states lists allowed values and defaults from the local game. The first lookup builds a local index automatically. Pass a block ID in query or several IDs in queries.",
    ],
    parameters: Type.Object({
      action: Type.Union([
        Type.Literal("search"),
        Type.Literal("read"),
        Type.Literal("translate"),
        Type.Literal("block_states"),
      ]),
      query: Type.Optional(
        Type.String({
          description:
            "Resource path fragment, exact entry path, language key or text, or one block ID.",
        }),
      ),
      queries: Type.Optional(
        Type.Array(Type.String(), {
          description: "Several block IDs for block_states.",
        }),
      ),
      preview: Type.Optional(
        Type.Boolean({
          description:
            "For block_states, set true to preview up to 12 static models.",
        }),
      ),
      locale: Type.Optional(
        Type.String({
          description: "Language code for translate. Default en_us.",
        }),
      ),
      ...paging,
    }),
    outputSchema: Type.Object(
      {
        status: Type.String(),
        message: Type.String(),
        items: Type.Optional(
          Type.Array(Type.Object({}, { additionalProperties: true })),
        ),
        image: Type.Optional(
          Type.Object({
            type: Type.Literal("image"),
            data: Type.String(),
            mimeType: Type.Literal("image/png"),
          }),
        ),
      },
      { additionalProperties: true },
    ),
    async execute(_id, q, signal, _u, ctx) {
      if (q.action === "block_states")
        return inspectBlockStates(ctx.cwd, q, signal);
      return inspectLocal(
        ctx.cwd,
        { ...q, query: q.query ?? "", scope: "data" },
        signal,
      );
    },
  });
}
