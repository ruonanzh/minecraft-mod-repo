import { vanillaAssets } from "./asset-index.ts";
import { searchSheet } from "./asset-sheet.ts";
import { stateModels, stateRows, type Properties } from "./block-states.ts";
import {
  checkGamePathsWithVersion,
  pathResult,
  PathIssue,
} from "./game-paths.ts";
import { launcherGameInputs } from "./launcher-game.ts";

export async function inspectBlockStates(
  cwd: string,
  p: { query?: string; queries?: string[]; preview?: boolean },
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const ids = [p.query ?? "", ...(p.queries ?? [])];
  try {
    return await lookupStates(cwd, ids, !!p.preview, signal);
  } catch (e) {
    if (!(e instanceof PathIssue)) throw e;
    const result = pathResult(() => {
      throw e;
    });
    const fail = { status: "FAIL", message: result.content[0].text };
    return { content: result.content, details: fail, structuredContent: fail };
  }
}

function properties(values: Properties | Record<string, string>) {
  return (
    Object.entries(values)
      .map(
        ([key, choices]) =>
          key + "=" + (Array.isArray(choices) ? choices.join("|") : choices),
      )
      .join(" ") || "none"
  );
}

async function lookupStates(
  cwd: string,
  queries: string[],
  preview: boolean,
  signal?: AbortSignal,
) {
  const { binding, launcherVersion } = checkGamePathsWithVersion(cwd);
  const game = launcherGameInputs(binding.launcherRoot, launcherVersion);
  let items: Awaited<ReturnType<typeof stateRows>>;
  try {
    items = await stateRows(game, queries, signal);
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof PathIssue) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    const next = reason.includes("JAVA_21_MISSING")
      ? "Check the local Java 21 runtime with check_runtime."
      : /INVALID_PLAY_LIBRARY|INVALID_VERSION_LIBRARIES|LIBRARY_PATH/.test(
            reason,
          )
        ? "Check the listed library and repair the version in Minecraft Launcher."
        : "Check the generator error and local cache permissions, then retry block_states.";
    const message = "FAIL: " + reason + "\nNEXT: " + next;
    const fail = { status: "FAIL", message };
    return {
      content: [{ type: "text" as const, text: message }],
      details: fail,
      structuredContent: fail,
    };
  }
  if (!items.length)
    throw Error("BLOCK_ID_REQUIRED: Supply a block ID in query or queries.");
  const catalog = preview ? vanillaAssets(cwd) : undefined;
  const models = catalog ? stateModels(catalog, items) : [];
  const image =
    models.length && catalog ? searchSheet(catalog, models, true) : undefined;
  const status = items.some((i) => !i.client) ? "WARN" : "PASS";
  const lines = [
    status +
      " | Minecraft " +
      binding.minecraftVersion +
      " | vanilla block states",
  ];
  for (const row of items) {
    const prefix = row.preview ? "#" + row.preview + " " : "";
    lines.push(
      prefix +
        row.id +
        (row.client && row.defaults
          ? " | Properties: " +
            properties(row.client) +
            " | Defaults: " +
            properties(row.defaults)
          : " | unknown block ID"),
    );
  }
  if (preview)
    lines.push(
      "Static model samples: " +
        models.length +
        ". Numbers refer to the image.",
    );
  const text = lines.join("\n");
  const message =
    text.length > 49000
      ? text.slice(0, 48800) + "\nTruncated. Request fewer IDs."
      : text;
  return {
    content: [
      { type: "text" as const, text: message },
      ...(image ? [image] : []),
    ],
    details: { items },
    structuredContent: { status, message, items, ...(image ? { image } : {}) },
  };
}
