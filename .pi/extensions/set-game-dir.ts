import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { setGameDir, pathResult } from "../lib/game-paths.ts";
import { assertWritableSession } from "../lib/session.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "set_game_dir",
    label: "Select Launcher Profile",
    description:
      "Record a launcher root and plan a new instance. Supply a profile key to select an existing independent instance.",
    promptSnippet: "Record a launcher root and plan a new instance",
    promptGuidelines: [
      "Select an existing launcher profile only when the player requests it. A failed selection preserves the previous binding.",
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
