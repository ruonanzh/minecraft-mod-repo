import { readRuntimeTargets } from "./runtime-pins.ts";
// neoforge-21.1.268.json pins net.neoforged.fancymodloader:loader:4.0.45.
// Numeric Maven intervals used by the pinned templates.
function accepts(range: unknown, target: string) {
  if (typeof range !== "string") return false;
  function compare(bound: string) {
    const a = target.split(".").map(Number),
      b = bound.split(".").map(Number);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const delta = (a[i] ?? 0) - (b[i] ?? 0);
      if (delta) return delta;
    }
    return 0;
  }
  const exact = /^\[(\d+(?:\.\d+)*)\]$/.exec(range);
  if (exact) return compare(exact[1]) === 0;
  const m = /^([[(])(\d+(?:\.\d+)*)?\s*,\s*(\d+(?:\.\d+)*)?([\])])$/.exec(
    range,
  );
  if (!m || !(m[2] || m[3])) return false;
  return (
    (m[2]
      ? compare(m[2]) > 0 || (compare(m[2]) === 0 && m[1] === "[")
      : m[1] === "(") &&
    (m[3]
      ? compare(m[3]) < 0 || (compare(m[3]) === 0 && m[4] === "]")
      : m[4] === ")")
  );
}
export function checkDependencies(meta: Record<string, unknown>, id: string) {
  if (
    meta.modLoader !== "javafml" ||
    !accepts(meta.loaderVersion, "4.0.45") ||
    typeof meta.license !== "string" ||
    !meta.license.trim()
  )
    throw Error("INVALID_LOADER_OR_LICENSE");
  const deps = meta.dependencies as Record<string, unknown>;
  const rows = deps?.[id];
  if (!Array.isArray(rows) || Object.keys(deps).length !== 1)
    throw Error("MISSING_DEPENDENCIES");
  const { minecraft, neoforge } = readRuntimeTargets();
  const targets = new Map([
    ["minecraft", minecraft],
    ["neoforge", neoforge],
  ]);
  const seen = new Set([id]);
  for (const row of rows) {
    if (seen.has(row.modId)) throw Error("DUPLICATE_DEPENDENCY");
    seen.add(row.modId);
    const version = targets.get(row.modId);
    if (
      !version ||
      row.type !== "required" ||
      !accepts(row.versionRange, version) ||
      !["BOTH", "CLIENT"].includes(row.side ?? "BOTH")
    )
      throw Error("INVALID_DEPENDENCY");
    targets.delete(row.modId);
  }
  if (targets.size) throw Error("MISSING_DEPENDENCIES");
}
