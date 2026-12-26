import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { runRuntime } from "../lib/runtime.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "check_runtime",
    label: "Check Runtime",
    description:
      "Check play files, development dependencies and client test prerequisites. This check is read-only.",
    promptSnippet:
      "Check Minecraft workspace readiness without installing files.",
    promptGuidelines: [
      "check_runtime verifies the instance, Java, NeoForge, JDK, MDK, Gradle and client helper preparation.",
      "check_runtime checks ModLens and Zod archives. It does not launch the game.",
    ],
    parameters: Type.Object({}, { additionalProperties: false }),
    async execute(_id, params, signal, _update, ctx) {
      if (Object.keys(params).length)
        throw Error("INVALID_ARGUMENT: check_runtime takes no arguments.");

      return runRuntime(ctx.cwd, false, signal);
    },
  });
}
