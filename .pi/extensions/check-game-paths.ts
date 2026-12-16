import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { checkGamePaths, pathResult } from "../lib/game-paths.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "check_game_paths",
    label: "Check Game Paths",
    description:
      "Check the planned or actual instance, launcher profile, game version and derived mods directory without writing files.",
    promptSnippet:
      "Check the planned or actual instance, launcher profile, game version and derived mods directory without writing files.",
    promptGuidelines: [
      "Check game paths before checking the runtime. A planned instance still needs setup.",
    ],
    parameters: Type.Object({}),
    async execute(_id, params, _s, _u, ctx) {
      return pathResult(() => checkGamePaths(ctx.cwd));
    },
  });
}
