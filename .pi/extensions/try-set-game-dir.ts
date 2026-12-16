import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { ensureGameDir, pathResult } from "../lib/game-paths.ts";
import { assertWritableSession } from "../lib/session.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "try_set_game_dir",
    label: "Discover Launcher Root",
    description:
      "Check the recorded instance. Without a recorded selection, plan an independent instance under the default launcher root.",
    promptSnippet:
      "Discover the default launcher root or check the recorded selection.",
    promptGuidelines: [
      "`try_set_game_dir` writes only workspace state. A failed check of recorded paths clears cached runtime state.",
    ],
    parameters: Type.Object({}),
    async execute(_id, params, _s, _u, ctx) {
      assertWritableSession(ctx);
      return pathResult(() => ensureGameDir(ctx.cwd));
    },
  });
}
