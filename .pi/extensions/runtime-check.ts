import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { runRuntime } from "../lib/runtime.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "check_runtime",
    label: "Check Runtime",
    description:
      "Report runtime readiness as `PASS` or `FAIL`. This check is read-only.",
    promptSnippet: "Check Minecraft Java Edition runtime files or build tools.",
    promptGuidelines: [
      "In `play` mode, `check_runtime` checks Java 21, Minecraft Java Edition and NeoForge for the bound instance.",
      "In `development` mode, `check_runtime` checks JDK 21, the MDK, the Gradle Wrapper and the Gradle distribution.",
      "In development mode, `check_runtime` defaults to `gametest`. Select `client` for ModLens archives.",
    ],
    parameters: Type.Object({
      target: Type.Optional(
        Type.Union([Type.Literal("gametest"), Type.Literal("client")]),
      ),
      mode: Type.Optional(
        Type.Union([Type.Literal("play"), Type.Literal("development")]),
      ),
    }),
    async execute(_id, params, signal, _update, ctx) {
      return runRuntime(ctx.cwd, false, params.mode, signal, params.target);
    },
  });
}
