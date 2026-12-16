import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { checkGamePaths, pathResult } from "../lib/game-paths.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "check_game_paths",
    label: "Check Game Paths",
    description:
      "Check the launcher profile, game version and instance paths without writing files.",
    promptSnippet:
      "Check the bound instance and its `mods/` directory.",
    promptGuidelines: [
      "`check_game_paths` reports a `planned` or `actual` instance on `PASS`. A plan does not establish runtime readiness.",
    ],
    parameters: Type.Object({}),
    async execute(_id, params, _s, _u, ctx) {
      return pathResult(() => checkGamePaths(ctx.cwd));
    },
  });
}
