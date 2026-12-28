import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { changeInstallation } from "../lib/mod-installation.ts";
import { assertWritableSession } from "../lib/session.ts";
export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "install_mod",
    label: "Install or Uninstall Mod",
    description:
      "Install the validated main JAR in the instance directory under `mods/`. Uninstall deletes the recorded copy.",
    promptSnippet:
      "Install or uninstall a mod for the bound instance.",
    promptGuidelines: [
      "`install_mod` manages the installation record in the instance directory. It preserves the project and world saves.",
    ],
    parameters: Type.Object({
      action: Type.Union([Type.Literal("install"), Type.Literal("uninstall")]),
      modDir: Type.Optional(
        Type.String({
          description:
            "Path to the project directory relative to the workspace root.",
        }),
      ),
    }),
    async execute(_id, params, _s, _u, ctx) {
      assertWritableSession(ctx);
      if (!["install", "uninstall"].includes(params.action))
        throw Error("INVALID_ACTION: Choose install or uninstall.");
      try {
        const result = await changeInstallation(
          ctx.cwd,
          [...ctx.sessionManager.getEntries()],
          params.action,
          params.modDir,
        );
        return {
          content: [
            {
              type: "text" as const,
              text: `PASS: ${params.action === "install" ? "Installed" : "Uninstalled"} ${result.modId}.`,
            },
          ],
          details: { ok: true, ...result },
        };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "UNKNOWN_ERROR";
        const reason =
          message.match(/^[A-Z][A-Z0-9_]+\b/)?.[0] ?? "INVALID_INSTALLATION";
        return {
          content: [
            {
              type: "text" as const,
              text: reason === "TEST_FAILED"
                ? `FAIL: ${message.slice(0, 500)}\nNEXT: Run all required checks on the current main JAR.`
                : `FAIL: ${reason}\nNEXT: Check the selected instance, build and installed JAR.`,
            },
          ],
          details: { ok: false, reason, detail: message.slice(0, 500) },
        };
      }
    },
  });
}
