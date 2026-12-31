import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { assetKey, type vanillaAssets } from "./asset-index.ts";
import { mergeHits, rank } from "./asset-search.ts";
import { comparison } from "./asset-sheet.ts";
import { capture, findBrowser } from "./structure-preview.ts";
import { paletteError } from "./structure.ts";
import { decodePng } from "./png.ts";

type Catalog = ReturnType<typeof vanillaAssets>;
type Part = {
  key: string;
  pools: string[];
  links: string[];
  size: number[];
  palettes: number;
  entities: number;
  entityIds: string[];
  blocks: number;
  visible: boolean;
  jigsaw: boolean;
};

const reader = fileURLToPath(
  new URL("../../tools/structure/templates.mjs", import.meta.url),
);
async function read<T>(
  catalog: Catalog,
  options?: { keys: string[]; palette: number },
  signal?: AbortSignal,
): Promise<T> {
  const { stdout } = await promisify(execFile)(
    process.versions.electron ? "node" : process.execPath,
    [reader, catalog.clientJar, ...(options ? [JSON.stringify(options)] : [])],
    { windowsHide: true, maxBuffer: 16 * 1024 * 1024, signal },
  );
  return JSON.parse(stdout);
}

// Cache metadata only. No templates or launcher paths in the workspace.
let cached: { id: string; parts: Promise<Part[]> } | undefined;
function templates(catalog: Catalog) {
  if (cached?.id !== catalog.clientId) {
    const parts = read<Part[]>(catalog);
    cached = { id: catalog.clientId, parts };
    parts.catch(() => {
      if (cached?.parts === parts) cached = undefined;
    });
  }
  return cached.parts;
}

export function templateKey(raw: string) {
  return assetKey(raw)
    .replace(/^(?:data\/minecraft\/)?structure\//, "")
    .replace(/\.nbt$/, "");
}

export async function selectTemplates(catalog: Catalog, keys: string[]) {
  const ids = keys.map(templateKey);
  if (!ids.length || ids.length > 200 || new Set(ids).size !== ids.length)
    throw Error("INVALID_SELECTION: Supply 1 to 200 distinct structure keys.");
  const parts = await templates(catalog);
  return ids.map((key) => {
    const part = parts.find((p) => p.key === key);
    if (!part)
      throw Error(
        "STRUCTURE_KEY: " +
          key +
          ". Use search_structure to select an original template key.",
      );
    return part;
  });
}

// Many templates have no translation entry. These aliases are search terms only.
const aliases: Record<string, string> = {
  ancient_city: "远古城市 古城",
  bastion: "堡垒遗迹 bastion_remnant",
  end_city: "末地城",
  fossil: "化石",
  igloo: "雪屋",
  nether_fossils: "下界化石",
  pillager_outpost: "掠夺者前哨站 哨塔",
  ruined_portal: "废弃传送门",
  shipwreck: "沉船 ship",
  trail_ruins: "古迹废墟",
  trial_chambers: "试炼密室",
  underwater_ruin: "海底废墟 海底遗迹 ocean_ruin",
  village: "村庄",
  woodland_mansion: "林地府邸 mansion",
  tower: "高塔 塔楼",
  watchtower: "瞭望塔",
  house: "房屋 民居",
  houses: "房屋",
  temple: "神殿",
  bridge: "桥",
  desert: "沙漠",
  plains: "平原",
  savanna: "热带草原",
  taiga: "针叶林",
  snowy: "雪地",
  market: "集市",
  ship: "船",
};
function labels(catalog: Catalog, key: string) {
  const [family, region] = key.split("/");
  const source = family === "village" ? family + "_" + region : family;
  const tokens = new Set([family, ...key.split(/[/_]/)]);
  const place =
    family === "village" && aliases[region]
      ? aliases[region] + aliases.village
      : key === "end_city/ship"
        ? "末地船"
        : "";
  return [
    source,
    place,
    ...catalog.structureNames(source),
    ...catalog.structureNames(region),
    [...tokens]
      .map((token) => aliases[token] ?? "")
      .join(" ")
      .trim(),
  ];
}

export async function searchStructures(
  ctx: ExtensionContext,
  catalog: Catalog,
  queries: string[],
  limit: number,
  preview: boolean,
  palette = 0,
  signal?: AbortSignal,
) {
  const terms = [...new Set(queries.map(templateKey).filter(Boolean))];
  if (!terms.length) throw Error("SEARCH_REQUIRED: Supply query or queries.");
  const parts = await templates(catalog);
  signal?.throwIfAborted();
  const candidates = parts.map((part) => ({
    part,
    names: labels(catalog, part.key),
  }));
  const groups = terms.map((term) => {
    const hits = [];
    const start = parts.find((p) => p.key === term && !p.visible);
    for (const { part, names } of candidates) {
      const linked = start?.links.some((pool) => part.pools.includes(pool));
      const score =
        (linked && preview) || part.entityIds.includes("minecraft:" + term)
          ? 99
          : rank(term, part.key, names);
      if (score)
        hits.push({
          ...part,
          score,
          source: names[0],
          ...(linked && { via: start!.key }),
        });
    }
    return hits.sort(
      (a, b) =>
        b.score - a.score || b.blocks - a.blocks || a.key.localeCompare(b.key),
    );
  });
  const candidatesForDisplay = preview
    ? groups.map((group) => group.filter((p) => p.visible || p.entities))
    : groups;
  const all = mergeHits(candidatesForDisplay, limit);
  if (
    all.length &&
    (!Number.isInteger(palette) ||
      palette < 0 ||
      all.some((p) => palette >= p.palettes))
  )
    throw paletteError(Math.min(...all.map((p) => p.palettes)));
  // Keep the sheet numbers aligned with the list, followed by text-only hits.
  if (preview) all.sort((a, b) => Number(b.visible) - Number(a.visible));
  const items = all.map((p, i) => ({ ...p, position: i + 1, palette }));
  const visible = items.filter((item) => item.visible);
  let image: ReturnType<typeof comparison> | undefined;
  let warning = "";
  if (preview && visible.length) {
    const browser = findBrowser();
    if (!browser) warning = "No supported browser found. Check Chrome or Edge.";
    else
      try {
        const keys = visible
          .filter((item) => item.palettes > 1)
          .map((item) => item.key);
        const variants = keys.length
          ? await read<string[]>(catalog, { keys, palette }, signal)
          : [];
        const pngs: Buffer[] = [];
        for (const item of visible) {
          const bytes =
            item.palettes > 1
              ? variants[keys.indexOf(item.key)]
              : catalog
                  .resource("data/minecraft/structure/" + item.key + ".nbt")!
                  .toString("base64");
          const { png } = await capture(ctx, browser, bytes, {}, signal);
          pngs.push(png);
        }
        image = comparison(visible.length, (i) => decodePng(pngs[i]), "models");
      } catch (e) {
        signal?.throwIfAborted();
        warning =
          (e instanceof Error ? e.message : String(e)) +
          " Retry a single key or set preview to false.";
      }
  }
  const status = warning ? "PARTIAL" : "PASS";
  const lines = [
    status +
      " | Minecraft " +
      catalog.version +
      " | " +
      items.length +
      " structure templates | palette " +
      palette,
  ];
  if (!items.length)
    lines.push(
      preview && groups.some((g) => g.length)
        ? "No visible blocks. Set preview to false for marker templates."
        : "No matching templates. Try a shorter name or a resource key.",
    );
  for (const i of items) {
    lines.push(
      "#" +
        i.position +
        "  " +
        i.key +
        " | " +
        i.size.join("x") +
        " | " +
        i.source +
        " | palettes=" +
        i.palettes +
        (i.jigsaw ? " | jigsaw" : "") +
        (i.entities ? " | entities=" + i.entities : "") +
        (i.entityIds.length ? " (" + i.entityIds.join(", ") + ")" : "") +
        (i.visible
          ? ""
          : i.entities
            ? " | no visible blocks"
            : " | markers only") +
        (i.via ? " | via " + i.via : ""),
    );
  }
  if (warning) lines.push(warning);
  return {
    details: {
      status,
      message: lines.join("\n"),
      version: catalog.version,
      items,
    },
    image,
  };
}
