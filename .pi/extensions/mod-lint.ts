import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { validateMod } from "../lib/mod-artifacts.ts";
import { resolveModDir } from "../lib/mod-identity.ts";
export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "validate_mod",
    label: "Validate Mod",
    description:
      "Check the project, build record, dependencies and main JAR. This check is read-only.",
    promptSnippet:
      "Check the main JAR against the current project.",
    promptGuidelines: [
      "`validate_mod` reports `PASS` or `FAIL` without running Gradle or the game.",
    ],
    parameters: Type.Object({
      modDir: Type.String({
        description:
          "Path to the project directory relative to the workspace root.",
      }),
    }),
    async execute(_id, params, _s, _u, ctx) {
      const mod = resolveModDir(ctx.cwd, params.modDir);
      try {
        const result = await validateMod(ctx.cwd, mod);
        return {
          content: [
            {
              type: "text" as const,
              text: `PASS: Checked the project, build record, dependencies and main JAR for ${result.modId} ${result.version}. Run the client test next.`,
            },
          ],
          details: { ok: true, ...result },
        };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "UNKNOWN_ERROR";
        const reason =
          message.match(/^[A-Z][A-Z0-9_]+\b/)?.[0] ?? "INVALID_ARTIFACTS";
        return {
          content: [
            {
              type: "text" as const,
              text: `FAIL: ${reason}\nNEXT: Check the project and dependencies. Rebuild the mod and run validate_mod again.`,
            },
          ],
          details: { ok: false, reason, detail: message.slice(0, 500) },
        };
      }
    },
  });
}
