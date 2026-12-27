import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { checkGamePathsWithVersion } from "../lib/game-paths.ts";
import {
  launcherGameInputs,
  launcherNeoFormHome,
} from "../lib/launcher-game.ts";
import { layout, resolveJava } from "../lib/runtime-java.ts";
import { inspectGame } from "../lib/inspect.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_game_code",
    label: "Inspect Game Code",
    description:
      "Search local Minecraft Java Edition and NeoForge JAR paths. Search NeoForge Java source text. Read resources, recipes or available Java source. Look up translations and Java member signatures.",
    promptSnippet:
      "Check exact game resources, localized names and API signatures for the selected build.",
    promptGuidelines: [
      "For `inspect_game_code`, `search` takes a path fragment. `read` takes an exact JAR entry path.",
      "For `inspect_game_code`, `search_source` matches literal text in NeoForge Java files and returns paths, line numbers and lines.",
      "For `inspect_game_code`, `members` accepts a simple or fully qualified class name. Use $ for nested classes. Filter field and method names with `member`.",
      "For `inspect_game_code`, `translate` takes a language key or text.",
    ],
    parameters: Type.Object({
      action: Type.Union([
        Type.Literal("search"),
        Type.Literal("search_source"),
        Type.Literal("read"),
        Type.Literal("translate"),
        Type.Literal("members"),
      ]),
      query: Type.String({
        description:
          "Path fragment, literal source text, exact entry path, language key or text, or simple or fully qualified Java class name.",
      }),
      member: Type.Optional(
        Type.String({
          description:
            "For members only. Case-insensitive field or method name fragment. Includes matching overloads.",
        }),
      ),
      locale: Type.Optional(
        Type.String({
          description: "Language code for translate. Default en_us.",
        }),
      ),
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
    }),
    async execute(_id, q, signal, _u, ctx) {
      const { binding, launcherVersion } = checkGamePathsWithVersion(ctx.cwd);
      const { launcherRoot, minecraftVersion, loaderVersion } = binding;
      const paths = layout();
      const neoFormHome = launcherNeoFormHome(
        launcherGameInputs(launcherRoot, launcherVersion),
        paths.gradleHome,
      );
      let javap: string | undefined;
      if (q.action === "members") {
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
        ctx.cwd,
      );
      const partial = r.missing.length > 0 || r.next !== null || r.ambiguous;
      const next = r.ambiguous
        ? "Repeat members with a fully qualified class name."
        : r.missing.length
          ? q.action === "search_source"
            ? "Check the matching NeoForge sources JAR in the local Gradle cache."
            : q.action === "members"
              ? "Check the mapped development JAR and JDK javap with check_runtime."
              : "Check the exact entry path and matching local files."
          : undefined;
      const text = [
        (r.notFound ? "WARN" : partial ? "PARTIAL" : "PASS") +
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
        ...(q.action === "members"
          ? ["Signatures only. No method bodies."]
          : []),
        ...r.page,
        ...r.missing.map((m) => "Missing: " + m),
        ...(next ? ["NEXT: " + next] : []),
        ...(r.next !== null
          ? ["NEXT: Repeat with offset=" + r.next + "."]
          : []),
      ].join("\n");
      return {
        content: [{ type: "text", text }],
        details: { ...r, minecraftVersion, loaderVersion },
      };
    },
  });
}
