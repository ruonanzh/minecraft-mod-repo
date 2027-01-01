import { readRuntimeTargets } from "./runtime-pins.ts";
import { runtimeCompatibility } from "./runtime-compatibility.ts";

function compare(a: string, b: string) {
  const x = a.split(".").map(Number),
    y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const delta = (x[i] ?? 0) - (y[i] ?? 0);
    if (delta) return delta;
  }
  return 0;
}

// FML uses Maven VersionRange. A bare version is a recommendation, not an
// exact requirement. Leave qualifier ordering to FML instead of guessing.
function accepts(spec: unknown, versions: string[]) {
  if (typeof spec !== "string") throw Error("INVALID_DEPENDENCY");
  if (!spec.startsWith("[") && !spec.startsWith("(")) return spec !== "";
  let unknown = false,
    matched = false,
    previous = "";
  for (const range of spec.trimEnd().split(/\s*,\s*(?=\[|\()/)) {
    const inclusiveStart = range.startsWith("[");
    const inclusiveEnd = range.endsWith("]");
    if (!inclusiveEnd && !range.endsWith(")"))
      throw Error("INVALID_DEPENDENCY");
    const parts = range
      .slice(1, -1)
      .split(",")
      .map((v) => v.trim());
    const [lo, hi = lo] = parts;
    if (
      parts.length === 1
        ? !inclusiveStart || !inclusiveEnd
        : parts.length !== 2 || lo === hi
    )
      throw Error("INVALID_DEPENDENCY");
    if (parts.length === 1 && !lo) continue;
    if ([lo, hi].some((v) => v && !/^\d+(?:\.\d+)*$/.test(v))) {
      unknown = true;
      previous = "";
      continue;
    }
    if (
      (lo && hi && compare(lo, hi) > 0) ||
      (previous && (!lo || compare(previous, lo) > 0))
    )
      throw Error("INVALID_DEPENDENCY");
    previous = hi;
    matched ||= versions.some(
      (v) =>
        (!lo || compare(v, lo) >= (inclusiveStart ? 0 : 1)) &&
        (!hi || compare(v, hi) <= (inclusiveEnd ? 0 : -1)),
    );
  }
  if (matched) return true;
  return unknown ? undefined : false;
}

export function checkDependencies(meta: Record<string, unknown>, id: string) {
  const { minecraft, neoforge } = readRuntimeTargets();
  const { neoForge } = runtimeCompatibility(minecraft, neoforge);
  if (
    meta.modLoader !== "javafml" ||
    typeof meta.loaderVersion !== "string" ||
    accepts(meta.loaderVersion, [neoForge.fmlVersion]) === false ||
    typeof meta.license !== "string" ||
    !meta.license.trim()
  )
    throw Error("INVALID_LOADER_OR_LICENSE");
  const deps = meta.dependencies as Record<string, unknown> | undefined;
  const rows = deps?.[id] ?? [];
  if (!Array.isArray(rows)) throw Error("INVALID_DEPENDENCY");
  const targets = new Map([
    ["minecraft", [minecraft, ...neoForge.compatibleMinecraft]],
    ["neoforge", [neoforge, ...neoForge.compatibleNeoForge]],
  ]);
  for (const row of rows) {
    const {
      type = "required",
      side = "BOTH",
      ordering = "NONE",
      versionRange = "*",
    } = row ?? {};
    const kind = typeof type === "string" ? type.toLowerCase() : "";
    if (
      typeof row?.modId !== "string" ||
      !["required", "optional", "incompatible", "discouraged"].includes(kind) ||
      !["BOTH", "CLIENT", "SERVER"].includes(side) ||
      !["NONE", "BEFORE", "AFTER"].includes(ordering)
    )
      throw Error("INVALID_DEPENDENCY");

    // Only the client's built-in versions are known at package validation time.
    const versions = targets.get(row.modId);
    const matches = accepts(versionRange, versions ?? []);
    if (
      !versions ||
      side === "SERVER" ||
      kind === "discouraged" ||
      matches === undefined
    )
      continue;
    if (kind === "incompatible" ? matches : !matches)
      throw Error("INVALID_DEPENDENCY");
  }
}
