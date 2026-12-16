import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { ensureGameDir, pathResult } from "../lib/game-paths.ts";
import { assertWritableSession } from "../lib/session.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "try_set_game_dir",
    label: "Discover Launcher Root",
    description:
      "Check the recorded selection. At the default launcher root, reuse a compatible independent instance or plan a new one.",
    promptSnippet:
      "Check the recorded selection, recover the workspace instance or plan a new one.",
    promptGuidelines: [
      "Use `try_set_game_dir` when setup needs a launcher root and the player supplied no path.",
      "`try_set_game_dir` writes only workspace state. A failed check of recorded paths clears cached runtime state.",
    ],
    parameters: Type.Object({}),
    async execute(_id, params, _s, _u, ctx) {
      assertWritableSession(ctx);
      return pathResult(() => ensureGameDir(ctx.cwd));
    },
  });
}
