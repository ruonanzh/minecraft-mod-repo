import { Type } from "typebox";
import { checkGamePathsWithVersion } from "./game-paths.ts";
import { launcherGameInputs, launcherNeoFormHome } from "./launcher-game.ts";
import { layout, resolveJava } from "./runtime-java.ts";
import { inspectGame, maxPageRows, type Query } from "./inspect.ts";
import { wikiLinks } from "./inspect-wiki.ts";

export const inspectionOutput = Type.Object({
  status: Type.String(),
  message: Type.String(),
  total: Type.Integer(),
  next: Type.Union([Type.Integer(), Type.Null()]),
  wiki: Type.Array(Type.String()),
  declaredIn: Type.Optional(Type.String()),
});

export const paging = {
  offset: Type.Optional(
    Type.Integer({ minimum: 0, description: "Zero-based result offset." }),
  ),
  limit: Type.Optional(
    Type.Integer({
      minimum: 1,
      description: `Rows per page. Default 40. Larger requests return up to ${maxPageRows} rows.`,
    }),
  ),
};

// Inspection only. Runtime checks still run every JDK version probe.
const probes = new Map<string, string>();

export async function inspectLocal(
  cwd: string,
  q: Query,
  signal?: AbortSignal,
) {
  const { binding, launcherVersion } = checkGamePathsWithVersion(cwd);
  const { launcherRoot, minecraftVersion, loaderVersion } = binding;
  const paths = layout();
  const neoFormHome = launcherNeoFormHome(
    launcherGameInputs(launcherRoot, launcherVersion),
    paths.gradleHome,
  );
  let javap: string | undefined;
  const bytecode = q.action === "bytecode";
  if (q.action === "members" || bytecode) {
    try {
      javap = (
        await resolveJava(launcherRoot, true, false, signal, undefined, probes)
      ).javap;
    } catch (e) {
      if (!(e instanceof Error && e.message === "JAVA_21_MISSING")) throw e;
    }
  }
  const r = await inspectGame(
    {
      launcherRoot,
      minecraftVersion,
      loaderVersion,
      ...paths,
      neoFormHome,
      javap,
    },
    q,
    signal,
    cwd,
  );
  const partial = r.missing.length > 0 || r.next !== null || r.ambiguous;
  const { pages, topics } = await wikiLinks(cwd, q, r);
  const absent = bytecode && r.className && !r.declaredIn && !r.missing.length;
  const noBody = r.hasCode === false;
  const signature = q.parameterTypes
    ? "(" + q.parameterTypes.join(", ") + ")"
    : "";
  const status =
    r.notFound || absent || noBody ? "WARN" : partial ? "PARTIAL" : "PASS";
  const next = r.ambiguous
    ? "Repeat " + q.action + " with a fully qualified class name."
    : r.missing.length
      ? q.scope === "code" &&
        r.missing.some((path) => path.endsWith("-sources.jar"))
        ? "Check the matching NeoForge sources JAR in the local Gradle cache."
        : q.scope === "api" || bytecode
          ? "Check the mapped development JAR and JDK javap with check_runtime."
          : "Check the exact entry path and matching local files."
      : absent || (bytecode && r.notFound)
        ? "Check the class and exact method name with inspect_game_api."
        : noBody
          ? "Check a concrete implementation of this method."
          : undefined;
  const text = [
    status +
      " Minecraft " +
      minecraftVersion +
      " / NeoForge " +
      loaderVersion +
      " | " +
      r.total +
      " rows",
    ...r.source.map((path, i) => "[" + (i + 1) + "] " + path),
    ...((q.limit ?? 0) > maxPageRows
      ? [`Page limited to ${maxPageRows} rows.`]
      : []),
    ...(pages.length
      ? [
          "API Wiki | Javadoc: " +
            pages.join(", ") +
            (topics.length ? " | Compare: " + topics.join(", ") : ""),
        ]
      : []),
    ...(r.notFound
      ? ["Class " + q.query + " was not found in the mapped JAR."]
      : []),
    ...(r.ambiguous ? ["Multiple classes match " + q.query + "."] : []),
    ...(q.action === "members" ? ["Signatures only. No method bodies."] : []),
    ...(r.declaredIn ? ["Bytecode | Declared in " + r.declaredIn] : []),
    ...(r.matches !== undefined ? ["Matching lines: " + r.matches] : []),
    ...(absent
      ? [
          "No matching method " +
            q.method +
            signature +
            " in the mapped class hierarchy.",
        ]
      : []),
    ...(noBody ? ["This declaration has no Java bytecode."] : []),
    ...r.page,
    ...r.missing.map((m) => "Missing: " + m),
    ...(next ? ["NEXT: " + next] : []),
    ...(r.next !== null ? ["NEXT: Repeat with offset=" + r.next + "."] : []),
  ].join("\n");
  return {
    content: [{ type: "text" as const, text }],
    details: { ...r, minecraftVersion, loaderVersion },
    structuredContent:
      q.scope === "data"
        ? { status, message: text }
        : {
            status,
            message: text,
            total: r.total,
            next: r.next,
            wiki: [...pages, ...topics],
            ...(r.declaredIn ? { declaredIn: r.declaredIn } : {}),
          },
  };
}
