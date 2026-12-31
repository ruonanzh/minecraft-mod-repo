import { Type } from "typebox";
import { checkGamePathsWithVersion } from "./game-paths.ts";
import { launcherGameInputs, launcherNeoFormHome } from "./launcher-game.ts";
import { layout, resolveJava } from "./runtime-java.ts";
import { inspectGame, type Query } from "./inspect.ts";

export const paging = {
  offset: Type.Optional(
    Type.Integer({ minimum: 0, description: "Zero-based result offset." }),
  ),
  limit: Type.Optional(
    Type.Integer({
      minimum: 1,
      maximum: 100,
      description: "Maximum rows. Default 40.",
    }),
  ),
};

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
      javap = (await resolveJava(launcherRoot, true, false, signal)).javap;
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
  const absent = bytecode && r.className && !r.declaredIn && !r.missing.length;
  const noBody = r.hasCode === false;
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
    ...(r.notFound
      ? ["Class " + q.query + " was not found in the mapped JAR."]
      : []),
    ...(r.ambiguous ? ["Multiple classes match " + q.query + "."] : []),
    ...(q.action === "members" ? ["Signatures only. No method bodies."] : []),
    ...(r.declaredIn ? ["Bytecode | Declared in " + r.declaredIn] : []),
    ...(absent
      ? ["No matching method " + q.method + " in the mapped class hierarchy."]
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
    ...(q.scope === "data"
      ? { structuredContent: { status, message: text } }
      : {}),
  };
}
