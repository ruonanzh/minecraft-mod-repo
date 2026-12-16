import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { setGameDir, pathResult } from "../lib/game-paths.ts";
import { assertWritableSession } from "../lib/session.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "set_game_dir",
    label: "Select Launcher Profile",
    description:
      "Record the player's launcher root and an instance plan or profile in workspace state. A failed selection preserves the previous binding.",
    promptSnippet:
      "Record a player-supplied launcher root or profile selection.",
    promptGuidelines: [
      "Use `set_game_dir` when the player supplies a launcher root or selects a launcher profile.",
      "With `profileKey`, `set_game_dir` selects an existing independent instance. Without it, `set_game_dir` records a plan.",
      "`set_game_dir` uses the launcher profile key and optional `profileFile` to identify an existing profile.",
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
