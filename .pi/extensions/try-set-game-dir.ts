import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { ensureGameDir, pathResult } from "../lib/game-paths.ts";
import { assertWritableSession } from "../lib/session.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "try_set_game_dir",
    label: "Discover Launcher Root",
    description:
      "Check a recorded instance or plan an independent instance under the default launcher root. Only workspace state changes.",
    promptSnippet:
      "Check a recorded instance or plan an independent instance under the default launcher root",
    promptGuidelines: [
      "Use this tool before setup when the player has not specified a launcher root.",
    ],
    parameters: Type.Object({}),
    async execute(_id, params, _s, _u, ctx) {
      assertWritableSession(ctx);
      return pathResult(() => ensureGameDir(ctx.cwd));
    },
  });
}
