import { readFile } from "node:fs/promises";
import { assetKey, type vanillaAssets } from "./asset-index.ts";

export type Properties = Record<string, string[]>;

// Keep the versioned renderer reference as the single source. Some special
// renderers read extra properties not present in the default model variants.
export async function previewStates() {
  const source = await readFile(
    new URL(
      "../../docs/structure/default-pack-block-states.md",
      import.meta.url,
    ),
    "utf8",
  );
  const index = new Map<string, Properties>();
  for (const section of source.split(/^### /m)) {
    const ids = section.match(/^(?:Block ids: |`minecraft:).*$/m)?.[0];
    if (!ids) continue;
    const fields: Properties = {};
    for (const [, name, values] of section.matchAll(
      /^- `(\w+)`: ((?:`[^\n`]+`(?: \| )?)+)/gm,
    )) {
      fields[name] = Array.from(values.matchAll(/`([^\n`]+)`/g), (m) => m[1]);
    }
    for (const [, id] of ids.matchAll(/`(minecraft:\w+)`/g))
      index.set(id, { ...index.get(id), ...fields });
  }
  return index;
}

type Catalog = ReturnType<typeof vanillaAssets>;

function visualProperties(catalog: Catalog, path: string) {
  const data = catalog.resource(
    "assets/minecraft/blockstates/" + path + ".json",
  );
  if (!data) return null;
  const state = JSON.parse(data.toString("utf8"));
  const fields = new Map<string, Set<string>>();
  function add(k: string, v: string) {
    const values = fields.get(k) ?? new Set<string>();
    for (const value of v.split("|")) values.add(value);
    fields.set(k, values);
  }
  for (const variant of Object.keys(state.variants ?? {}))
    for (const pair of variant.split(",")) {
      const [k, v] = pair.split("=");
      if (v !== undefined) add(k, v);
    }
  function condition(when: object) {
    for (const [k, v] of Object.entries(when)) {
      if (Array.isArray(v)) v.forEach(condition);
      else add(k, String(v));
    }
  }
  for (const part of state.multipart ?? []) if (part.when) condition(part.when);
  return Object.fromEntries([...fields].map(([k, v]) => [k, [...v]]));
}

export async function stateRows(
  catalog: Catalog | undefined,
  queries: string[],
) {
  const names = queries
    .map((q) => assetKey(q).replace(/^(block|blockstates)\//, ""))
    .filter(Boolean);
  const index = await previewStates();
  return [...new Set(names)].map((name) => {
    const id = name.includes(":") ? name : "minecraft:" + name;
    return {
      id,
      client:
        catalog && !name.includes(":") ? visualProperties(catalog, name) : null,
      lodestone: index.get(id) ?? null,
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
