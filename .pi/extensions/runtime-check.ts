import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { runRuntime } from "../lib/runtime.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "check_runtime",
    label: "Check Runtime",
    description:
      "Check runtime prerequisites for play, GameTest or the hidden client. This read-only check reports `PASS` or `FAIL`.",
    promptSnippet: "Check play, GameTest or hidden client runtime prerequisites.",
    promptGuidelines: [
      "Use `check_runtime` for setup or status requests. In `play` mode it checks Java 21, Minecraft Java Edition and NeoForge for the bound instance.",
      "In `development` mode, `check_runtime` checks JDK 21, the MDK, the Gradle Wrapper and the Gradle distribution.",
      "In development mode, `check_runtime` defaults to `gametest` to check the prepared GameTest environment. The `client` target checks the ModLens and Zod archives.",
      "`check_runtime` checks local prerequisites. See `docs/runtime-dependencies.md` for scope and ownership.",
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
