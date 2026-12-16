import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { runRuntime } from "../lib/runtime.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "check_runtime",
    label: "Check Runtime",
    description:
      "Check Java 21 and the bound Minecraft instance for play or verify the JDK and build tools for development. Read only.",
    promptSnippet: "Check Minecraft play or development requirements",
    promptGuidelines: [
      "Use check_runtime with mode play before playing and development before building.",
    ],
    parameters: Type.Object({
      mode: Type.Optional(
        Type.Union([Type.Literal("play"), Type.Literal("development")]),
      ),
    }),
    async execute(_id, params, signal, _update, ctx) {
      return runRuntime(ctx.cwd, false, params.mode, signal);
    },
  });
}
