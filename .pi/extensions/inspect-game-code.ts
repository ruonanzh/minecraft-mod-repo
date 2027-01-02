import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import {
  inspectLocal,
  inspectionOutput,
  paging,
} from "../lib/inspect-local.ts";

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
      "For `inspect_game_code`, `bytecode` takes a simple or fully qualified class name in `query` and an exact method name in `method`. By default, it shows all overloads in the first declaring class. Use parameterTypes to select an overload.",
      "For inspect_game_code, use contains to find literal text inside a method before paging. Set context for nearby lines. Without contains, context has no effect.",
      "In Code Mode, use text(result.message) for inspect_game_code. Use result.next as offset for the next page when it is not null.",
      "For inspect_game_code, open the API Wiki paths in result.wiki to compare related NeoForge APIs and read their Javadoc.",
      "In Code Mode, use store and load to reuse small inspect_game_code results across calls.",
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
      parameterTypes: Type.Optional(
        Type.Array(Type.String(), {
          description:
            "Optional. For bytecode only. List Java parameter types in order. Use simple or fully qualified names without generics. Use [] for no parameters.",
        }),
      ),
      contains: Type.Optional(
        Type.String({
          description:
            "For bytecode only. Case-sensitive text in the method body.",
        }),
      ),
      context: Type.Optional(
        Type.Integer({
          minimum: 0,
          description:
            "Lines before and after each match. Default 3. Use 0 for matching lines only. Ignored without contains.",
        }),
      ),
      ...paging,
    }),
    outputSchema: inspectionOutput,
    async execute(_id, q, signal, _u, ctx) {
      return inspectLocal(ctx.cwd, { ...q, scope: "code" }, signal);
    },
  });
}
