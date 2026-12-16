import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { setGameDir, pathResult } from "../lib/game-paths.ts";
import { assertWritableSession } from "../lib/session.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "set_game_dir",
    label: "Select Launcher Profile",
    description:
      "Record a launcher root in workspace state. A failed selection preserves the previous binding.",
    promptSnippet:
      "Plan a new instance or select an existing launcher profile.",
    promptGuidelines: [
      "With `profileKey`, `set_game_dir` selects an existing independent instance. Without it, `set_game_dir` records a plan.",
    ],
    parameters: Type.Object({
      path: Type.String({
        description: "Launcher root or launcher profile file path.",
      }),
      profileFile: Type.Optional(
        Type.String({
          description: "Launcher profile file name inside the launcher root.",
        }),
      ),
      profileKey: Type.Optional(
        Type.String({
          description: "Existing launcher profile key selected by the player.",
        }),
      ),
    }),
    async execute(_id, params, _s, _u, ctx) {
      assertWritableSession(ctx);
      return pathResult(() => setGameDir(ctx.cwd, params));
    },
  });
}
