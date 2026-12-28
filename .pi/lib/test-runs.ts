import fs from "node:fs";
import { join } from "node:path";
import { safe } from "./runtime-files.ts";

export function runIds(root: string) {
  return fs
    .readdirSync(root)
    .filter((s) => /^\d{8}T\d{9}Z-[a-f0-9]{8}$/.test(s))
    .sort()
    .reverse();
}

// A receipt can reference a recorded run. It does not certify gameplay.
export function installationRun(mod: string, sha256: string) {
  const root = join(mod, ".preview", "test-runs");
  if (!safe(root)) return;
  for (const id of runIds(root)) {
    const file = join(root, id, "verdict.json");
    if (!safe(file)?.isFile()) continue;
    const result = JSON.parse(fs.readFileSync(file, "utf8"));
    if (result.sha256 !== sha256) continue;
    if (result.status === "FAIL")
      throw Error("TEST_FAILED: " + (result.reason || id));
    if (result.status === "PASS") return id;
  }
}
