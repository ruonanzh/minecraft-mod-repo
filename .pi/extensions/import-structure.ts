import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { mkdtemp, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkGamePaths } from "../lib/game-paths.ts";
import { runProcess } from "../lib/proc.ts";
import { safe } from "../lib/runtime-files.ts";
import { assertWritableSession } from "../lib/session.ts";
import { structurePaths } from "../lib/structure.ts";

function next(reason: string) {
  if (/WORLD_BUSY/.test(reason)) return "Close the selected world and retry.";
  if (/SITE_CHANGED|SITE_CARD|WORLD_MISSING/.test(reason))
    return "Check the selected save and refresh the site preview. Review changes with the player before import.";
  if (/WORLD_COPY|WORLD_LINK|ENOSPC|EACCES/.test(reason))
    return "Check disk space, direct paths and file access for both saves.";
  if (/WORLD_VERSION|WORLD_DIMENSION/.test(reason))
    return "Select a local Java Edition 1.21.1 world and a vanilla dimension.";
  if (/IMPORT_FAILED|PLAYER_CHANGED|PLACEMENT_MISMATCH|WORLD_NAME/.test(reason))
    return "Check world compatibility and placement. The copy failed verification.";
  return "Check the selected instance with check_game_paths and the import dependencies with check_runtime.";
}

function reply(message: string, data: Record<string, unknown>) {
  const result = { message, ...data };
  return {
    content: [{ type: "text" as const, text: message }],
    details: result,
    structuredContent: result,
  };
}

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "import_structure",
    label: "Import structure",
    description:
      "Place the building from a saved site card in a new copy of the local world. The source world stays unchanged.",
    promptSnippet: "Import a saved site card into a new world copy.",
    promptGuidelines: [
      "`import_structure` uses the saved position and rotation. Import only when the player explicitly requests it. Approving a design or saving a position does not authorize import, even into a copy.",
    ],
    parameters: Type.Object({
      card: Type.String({
        description:
          "Site card path relative to the bound mod or workspace root.",
      }),
    }),
    async execute(_id, p, signal, _update, ctx) {
      assertWritableSession(ctx);
      const { mod, file, display } = await structurePaths(ctx);
      const card = file(p.card, ".html");
      if (!card.endsWith(".modpage.html") || !safe(card)?.isFile())
        throw Error("SITE_CARD: Check the site card at " + display(card) + ".");
      let folder: string | undefined;
      try {
        const binding = checkGamePaths(ctx.cwd);
        if (binding.phase !== "actual")
          throw Error("WORLD_TARGET: The instance is not ready.");
        folder = await mkdtemp(join(binding.gameDir, ".pi-import-"));
        const runner = fileURLToPath(
          new URL("../../tools/structure/import-world.mjs", import.meta.url),
        );
        const run = await runProcess(
          process.versions.electron ? "node" : process.execPath,
          [runner, folder, card, basename(mod)],
          { cwd: ctx.cwd, signal, timeoutMs: 1300000 },
        );
        if (run.code || !run.stdout.trim())
          throw Error(
            "IMPORT_FAILED: " + (run.stderr.trim().slice(-400) || "No result."),
          );
        const data = JSON.parse(run.stdout.trim().split("\n").at(-1)!);
        if (data.error) throw Error(data.error);
        const warnings = [];
        if (data.stateDifferences)
          warnings.push(
            "Block states differ at " +
              data.stateDifferences +
              " positions. First difference at [" +
              data.firstDifference +
              "].",
          );
        if (data.previousMods.length)
          warnings.push(
            "Mods in the source history were absent during placement: " +
              data.previousMods.join(", ") +
              ". Check compatibility.",
          );
        return reply(
          [
            (warnings.length ? "WARN" : "PASS") +
              ": Created " +
              data.name +
              " | " +
              data.destination,
            "Source unchanged: " +
              data.source +
              " | " +
              data.dimension +
              " | [" +
              data.at +
              "] | " +
              data.rotation +
              " deg",
            "Replaced: " +
              data.replaced +
              " | Filled: " +
              data.filled +
              " | Block entities affected: " +
              data.blockEntities,
            "Read back " +
              data.total +
              " block types. Player data and game rules match. Gameplay untested.",
            ...warnings,
          ].join("\n"),
          { ok: true, ...data },
        );
      } catch (error) {
        signal?.throwIfAborted();
        const reason = error instanceof Error ? error.message : String(error);
        return reply("FAIL: " + reason + "\nNEXT: " + next(reason), {
          ok: false,
          reason,
        });
      } finally {
        if (folder)
          await rm(folder, {
            recursive: true,
            force: true,
            maxRetries: 4,
          }).catch(() => undefined);
      }
    },
  });
}
