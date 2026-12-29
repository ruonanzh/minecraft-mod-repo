import { readFile } from "node:fs/promises";
import { replaceArt } from "./art.ts";
import { join } from "node:path";
import { generateBlockReport } from "./block-report.ts";
import type { launcherGameInputs } from "./launcher-game.ts";
import { serialize } from "./proc.ts";
import { safe } from "./runtime-files.ts";
import { runtimeRoot } from "./runtime-layout.ts";
import { assetKey, type vanillaAssets } from "./asset-index.ts";

export type Properties = Record<string, string[]>;

type Catalog = ReturnType<typeof vanillaAssets>;

type Entry = { properties: Properties; defaults: Record<string, string> };
type Index = Record<string, Entry>;

async function blockIndex(
  game: ReturnType<typeof launcherGameInputs>,
  signal?: AbortSignal,
) {
  const dir = join(runtimeRoot(), "block-states");
  const file = join(dir, game.clientSha1 + ".json");
  return serialize(file, async () => {
    signal?.throwIfAborted();
    if (safe(file)?.isFile()) {
      try {
        const data: Index = JSON.parse(await readFile(file, "utf8"));
        if (
          data &&
          Object.keys(data).length &&
          Object.values(data).every((row) => row?.properties && row.defaults)
        )
          return data;
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }
    const report = await generateBlockReport(game, signal);
    const index: Index = {};
    for (const [id, block] of Object.entries(report)) {
      const state = block.states.find((s) => s.default);
      if (!state) throw Error("BLOCK_REPORT: Missing default for " + id);
      index[id] = {
        properties: block.properties ?? {},
        defaults: state.properties ?? {},
      };
    }
    if (!Object.keys(index).length)
      throw Error("BLOCK_REPORT: Empty block list.");
    signal?.throwIfAborted();
    await replaceArt(file, JSON.stringify(index));
    return index;
  });
}

export async function stateRows(
  game: ReturnType<typeof launcherGameInputs>,
  queries: string[],
  signal?: AbortSignal,
) {
  const names = queries
    .map((q) => assetKey(q).replace(/^(block|blockstates)\//, ""))
    .filter(Boolean);
  if (!names.length) return [];
  const index = await blockIndex(game, signal);
  return [...new Set(names)].map((name) => {
    const id = name.includes(":") ? name : "minecraft:" + name;
    return {
      id,
      client: index[id]?.properties ?? null,
      defaults: index[id]?.defaults ?? null,
      preview: null as number | null,
    };
  });
}

// A block may use a dynamically drawn model. Skip only that tile.
export function stateModels(
  catalog: Catalog,
  items: Awaited<ReturnType<typeof stateRows>>,
) {
  const models = [];
  for (const item of items) {
    if (!item.client) continue;
    const key = item.id.replace(/^minecraft:/, "block/");
    try {
      const model = catalog.model(key);
      if (model.elements && !model.missing.length)
        item.preview = models.push({ key });
    } catch {
      // The model lookup is optional. The block properties still apply.
    }
    if (models.length === 12) break;
  }
  return models;
}
