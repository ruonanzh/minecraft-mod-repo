import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { inspectLocal, paging } from "../lib/inspect-local.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_game_code",
    label: "Inspect Game Code",
    description:
      "Search NeoForge Java source and inspect mapped Minecraft or NeoForge method bytecode.",
    promptSnippet:
      "Search NeoForge Java source and inspect mapped Minecraft or NeoForge method bytecode.",
    promptGuidelines: [
      "For `inspect_game_code`, `search` takes a source path fragment. `read` takes an exact .java entry path.",
      "For `inspect_game_code`, `search_source` matches literal text in NeoForge Java files and returns paths, line numbers and lines.",
      "For `inspect_game_code`, `bytecode` takes a simple or fully qualified class name in `query` and an exact method name in `method`. It shows the first declaring class and its overloads.",
    ],
    parameters: Type.Object({
      action: Type.Union([
        Type.Literal("search"),
        Type.Literal("search_source"),
        Type.Literal("read"),
        Type.Literal("bytecode"),
      ]),
      query: Type.String({
        description:
          "Source path fragment, literal source text or exact .java entry path. For bytecode, supply a class name. Use $ for nested classes.",
      }),
      method: Type.Optional(
        Type.String({
          description:
            "Required for bytecode only. Exact, case-sensitive method name. Use <init> for constructors or <clinit> for the static initializer.",
        }),
      ),
      ...paging,
    }),
    async execute(_id, q, signal, _u, ctx) {
      return inspectLocal(ctx.cwd, { ...q, scope: "code" }, signal);
    },
  });
}
