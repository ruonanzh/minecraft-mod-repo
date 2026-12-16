import { realpath } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";

export async function boundModDirectory(cwd: string, entries: unknown[], helperMessage: string) {
  const rows = entries as Array<{ type?: string; customType?: string; data?: { modPath?: string } }>;
  if (rows.some(row => row.type === "custom" && row.customType === "game-helper")) {
    throw new Error(`HELPER_READ_ONLY: ${helperMessage}`);
  }
  const binding = rows.findLast(row => row.type === "custom" && row.customType === "mod")?.data?.modPath;
  if (typeof binding !== "string" || !binding) {
    throw new Error("NO_BOUND_MOD: Create a mod directory first.");
  }
  const workspace = await realpath(cwd);
  const mod = await realpath(resolve(cwd, binding));
  const segments = relative(workspace, mod).split(sep);
  if (segments.length !== 2 || segments[0] !== "your_mods") {
    throw new Error("INVALID_MOD_DIR: Use a mod directory in your_mods.");
  }
  return { workspace, mod };
}
