import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { runRuntime } from "../lib/runtime.ts";
import { assertWritableSession } from "../lib/session.ts";
export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "install_runtime",
    label: "Install Runtime",
    description:
      "Prepare missing play, GameTest or hidden client runtime prerequisites during setup. Reuse compatible Java 21 or download it when needed.",
    promptSnippet: "Install missing prerequisites for play, GameTest or the hidden client.",
    promptGuidelines: [
      "In `play` mode, `install_runtime` can write NeoForge files, create the instance directory and add a launcher profile.",
      "In `development` mode, `install_runtime` can download JDK 21, the MDK and Gradle into the local build cache.",
      "In development mode, `install_runtime` defaults to `gametest` to prepare GameTest dependencies. The `client` target downloads the ModLens and Zod archives without launching Minecraft.",
      "`install_runtime` leaves Minecraft client and asset downloads to Minecraft Launcher. See `docs/runtime-dependencies.md` for sources and effects.",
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
      assertWritableSession(ctx);
      return runRuntime(ctx.cwd, true, params.mode, signal, params.target);
    },
  });
}
