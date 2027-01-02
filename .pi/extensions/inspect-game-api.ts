import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import {
  inspectLocal,
  inspectionOutput,
  paging,
} from "../lib/inspect-local.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_game_api",
    label: "Inspect Game API",
    description:
      "Search mapped Java classes and inspect field and method signatures.",
    promptSnippet:
      "Check Minecraft and NeoForge class names and Java signatures for the selected build.",
    promptGuidelines: [
      "For inspect_game_api, search takes a class name or path fragment.",
      "For inspect_game_api, members accepts a simple or fully qualified class name. Use $ for nested classes. Filter field and method names with member.",
      "In Code Mode, use text(result.message) for inspect_game_api. Use result.next as offset for the next page when it is not null.",
      "For inspect_game_api, open the API Wiki paths in result.wiki to compare related NeoForge APIs and read their Javadoc.",
      "In Code Mode, use store and load to reuse small inspect_game_api results across calls.",
    ],
    parameters: Type.Object({
      action: Type.Union([Type.Literal("search"), Type.Literal("members")]),
      query: Type.String({
        description:
          "Class name or path fragment for search. Simple or fully qualified Java class name for members.",
      }),
      member: Type.Optional(
        Type.String({
          description:
            "For members only. Case-insensitive field or method name fragment. Includes matching overloads.",
        }),
      ),
      ...paging,
    }),
    outputSchema: inspectionOutput,
    async execute(_id, q, signal, _u, ctx) {
      return inspectLocal(ctx.cwd, { ...q, scope: "api" }, signal);
    },
  });
}
