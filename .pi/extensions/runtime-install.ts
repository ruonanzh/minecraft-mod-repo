import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { runRuntime } from "../lib/runtime.ts";
import { assertWritableSession } from "../lib/session.ts";
export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "install_runtime",
    label: "Install Runtime",
    description:
      "Prepare the bound instance and NeoForge for play or download verified development tools. Reuse available Java 21.",
    promptSnippet:
      "Prepare missing Minecraft runtime files for requested setup",
    promptGuidelines: [
      "Use install_runtime for requested setup when check_runtime reports missing files.",
    ],
    parameters: Type.Object({
      mode: Type.Optional(
        Type.Union([Type.Literal("play"), Type.Literal("development")]),
      ),
    }),
    async execute(_id, params, signal, _update, ctx) {
      assertWritableSession(ctx);
      return runRuntime(ctx.cwd, true, params.mode, signal);
    },
  });
}
