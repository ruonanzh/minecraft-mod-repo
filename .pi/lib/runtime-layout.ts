import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import type { RuntimeTargets } from "./runtime-pins.ts";

type PlayTargets = Pick<RuntimeTargets, "minecraft" | "neoforge">;
type BuildTargets = PlayTargets & Pick<RuntimeTargets, "modDevGradle">;

export function runtimeRoot() {
  return join(homedir(), ".gamer-agent-pi", "decompiled", "minecraft-mod-repo");
}

function playVersion(targets: PlayTargets) {
  return `mc-${targets.minecraft}-neo-${targets.neoforge}`;
}

export function runtimeBuildRoot(targets: BuildTargets) {
  return join(
    runtimeRoot(),
    `${playVersion(targets)}-mdg-${targets.modDevGradle}`,
  );
}

export function runtimePlayReceiptPaths(
  targets: PlayTargets,
  launcherRoot: string,
) {
  const launcherKey = createHash("sha256").update(launcherRoot).digest("hex");
  const name = `installed-${launcherKey}.json`;
  // This release stored play receipts in the development cache before the paths split.
  const legacyRoot = runtimeBuildRoot({ ...targets, modDevGradle: "2.0.150" });
  return {
    current: join(runtimeRoot(), playVersion(targets), "play-receipts", name),
    legacy: join(legacyRoot, "bootstrap", name),
  };
}
