import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { runRuntime } from "../lib/runtime.ts";
import { assertWritableSession } from "../lib/session.ts";
export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "install_runtime",
    label: "Install Runtime",
    description:
      "Prepare the Minecraft play instance, development tools and client checks. Report reused and downloaded dependencies.",
    promptSnippet: "Install missing workspace dependencies.",
    promptGuidelines: [
      "install_runtime can add a launcher profile, create the instance and publish NeoForge libraries.",
      "install_runtime prepares JDK 21, the MDK, Gradle, the test helper, ModLens and Zod in local caches. Minecraft Launcher supplies the client and assets.",
    ],
    parameters: Type.Object({}, { additionalProperties: false }),
    async execute(_id, params, signal, _update, ctx) {
      if (Object.keys(params).length)
        throw Error("INVALID_ARGUMENT: install_runtime takes no arguments.");
      assertWritableSession(ctx);
      return runRuntime(ctx.cwd, true, signal);
    },
  });
}
