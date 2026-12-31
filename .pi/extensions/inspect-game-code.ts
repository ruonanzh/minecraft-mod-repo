import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { inspectLocal, paging } from "../lib/inspect-local.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_game_code",
    label: "Inspect Game Code",
    description: "Search and read available NeoForge Java source files.",
    promptSnippet:
      "Check NeoForge implementation details in the available Java source.",
    promptGuidelines: [
      "For `inspect_game_code`, `search` takes a source path fragment. `read` takes an exact .java entry path.",
      "For `inspect_game_code`, `search_source` matches literal text in NeoForge Java files and returns paths, line numbers and lines.",
    ],
    parameters: Type.Object({
      action: Type.Union([
        Type.Literal("search"),
        Type.Literal("search_source"),
        Type.Literal("read"),
      ]),
      query: Type.String({
        description:
          "Source path fragment, literal source text or exact .java entry path.",
      }),
      ...paging,
    }),
    async execute(_id, q, signal, _u, ctx) {
      return inspectLocal(ctx.cwd, { ...q, scope: "code" }, signal);
    },
  });
}
