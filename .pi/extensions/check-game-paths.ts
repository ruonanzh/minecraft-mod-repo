import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { checkGamePaths, pathResult } from "../lib/game-paths.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "check_game_paths",
    label: "Check Game Paths",
    description:
      "Check recorded launcher and instance paths and the Minecraft Java Edition 1.21.1 manifest and client JAR. This check is read-only.",
    promptSnippet:
      "Check the launcher root, game version and bound instance.",
    promptGuidelines: [
      "Use `check_game_paths` for setup or status requests. It reports `PASS` for a valid `planned` or `actual` instance.",
      "`check_game_paths` accepts a valid independent instance plan before its instance directory exists.",
    ],
    parameters: Type.Object({}),
    async execute(_id, params, _s, _u, ctx) {
      return pathResult(() => checkGamePaths(ctx.cwd));
    },
  });
}
