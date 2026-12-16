import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { runRuntime } from "../lib/runtime.ts";
import { assertWritableSession } from "../lib/session.ts";
export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "install_runtime",
    label: "Install Runtime",
    description:
      "Prepare missing runtime files. Reuse compatible Java 21 or download it when needed.",
    promptSnippet: "Prepare the bound instance or development tools.",
    promptGuidelines: [
      "In `play` mode, `install_runtime` can write NeoForge files, create the instance directory and add a launcher profile.",
      "In `development` mode, `install_runtime` can download JDK 21, the MDK and Gradle into the build cache.",
      "In development mode, `install_runtime` defaults to `gametest`. Select `client` for ModLens archives.",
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
