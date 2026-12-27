import type {
  ExtensionAPI,
  ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { artFiles, replaceArt } from "../lib/art.ts";
import { safe } from "../lib/runtime-files.ts";
import { serialize } from "../lib/proc.ts";
import { assetKey, vanillaAssets } from "../lib/asset-index.ts";
import { comparison } from "../lib/asset-sheet.ts";
import { decodePng } from "../lib/png.ts";
import { pathResult, PathIssue } from "../lib/game-paths.ts";

type Catalog = ReturnType<typeof vanillaAssets>;
type Item = ReturnType<Catalog["info"]>;
async function extract(
  ctx: ExtensionContext,
  catalog: Catalog,
  items: Item[],
  signal?: AbortSignal,
) {
  const files = await artFiles(ctx);
  const root = join(files.mod, ".preview", "vanilla", catalog.version);
  return serialize(root, async () => {
    const pending = [];
    const results = [];
    let total = 0;
    for (const item of items) {
      const target = files.path(join(root, item.key + ".png"), ".png");
      const bytes = catalog.bytes(item.key),
        metadata = catalog.metadata(item.key);
      total += bytes.length + (metadata?.length ?? 0);
      if (total > 64 * 1024 * 1024)
        throw Error("BATCH_SIZE: Use fewer keys per batch.");
      let cacheHit = true;
      for (const [path, data] of [
        [target, bytes],
        [files.path(target + ".mcmeta", ".mcmeta"), metadata],
      ] as const) {
        if (safe(path)) {
          if (!data || !(await readFile(path)).equals(data))
            throw Error(
              "ASSET_CONFLICT: " +
                files.display(path) +
                " differs from the original. Move the edited copy to a new name.",
            );
        } else if (data) {
          cacheHit = false;
          pending.push({ path, data });
        }
      }
      results.push({ ...item, png: files.display(target), cacheHit });
    }
    signal?.throwIfAborted();
    for (const { path, data } of pending) await replaceArt(path, data);
    return results;
  });
}
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "find_game_asset",
    label: "Find Minecraft textures",
    description:
      "Search local vanilla Minecraft textures by Chinese name, English name or resource key. Inspect models, compare textures and extract original files.",
    promptSnippet:
      "Find vanilla textures and inspect model faces in the bound client.",
    promptGuidelines: [
      "find_game_asset uses keys like item/apple or block/oak_log. Only extract and batch write to the bound mod. In Code Mode show preview with image(result.image) and print result.items.",
    ],
    parameters: Type.Object({
      action: Type.Union([
        Type.Literal("search"),
        Type.Literal("info"),
        Type.Literal("model"),
        Type.Literal("preview"),
        Type.Literal("extract"),
        Type.Literal("batch"),
      ]),
      query: Type.Optional(
        Type.String({
          description: "Search name, filename or resource key. Up to 20 hits.",
        }),
      ),
      type: Type.Optional(
        Type.String({
          description:
            "Texture directory for search, such as item, block or entity.",
        }),
      ),
      key: Type.Optional(
        Type.String({
          description:
            "Texture key for info or extract. Model or block state key for model.",
        }),
      ),
      keys: Type.Optional(
        Type.Array(Type.String(), {
          minItems: 1,
          maxItems: 200,
          description:
            "Preview up to 12 numbered textures or batch extract up to 200.",
        }),
      ),
    }),
    outputSchema: Type.Object(
      {
        status: Type.String(),
        message: Type.String(),
        items: Type.Optional(
          Type.Array(Type.Object({}, { additionalProperties: true })),
        ),
        image: Type.Optional(
          Type.Object({
            type: Type.Literal("image"),
            data: Type.String(),
            mimeType: Type.Literal("image/png"),
          }),
        ),
      },
      { additionalProperties: true },
    ),
    async execute(_id, p, signal, _update, ctx) {
      signal?.throwIfAborted();
      let catalog: Catalog;
      try {
        catalog = vanillaAssets(ctx.cwd);
      } catch (e) {
        if (!(e instanceof PathIssue)) throw e;
        const result = pathResult(() => {
          throw e;
        });
        const fail = { status: "FAIL", message: result.content[0].text };
        return {
          content: result.content,
          details: fail,
          structuredContent: fail,
        };
      }
      const { version, chinese } = catalog;
      const message = chinese
        ? "Local vanilla textures."
        : "No local Simplified Chinese names. Search by English name or resource key.";
      const head = { status: "PASS", message, version, chinese };
      let image: ReturnType<typeof comparison> | undefined;
      const data = async () => {
        if (p.action === "search") {
          if (!p.query?.trim() && !p.type?.trim())
            throw Error("SEARCH_REQUIRED: Supply query or type.");
          return { ...head, items: catalog.search(p.query ?? "", p.type) };
        }
        if (p.action === "model") {
          if (!p.key)
            throw Error("KEY_REQUIRED: Supply an item or block model key.");
          return { ...head, ...catalog.model(assetKey(p.key)) };
        }
        const multi = p.action === "batch" || p.action === "preview";
        const keys = (multi ? p.keys : p.key ? [p.key] : undefined)?.map(
          assetKey,
        );
        const max = p.action === "preview" ? 12 : 200;
        if (
          !keys?.length ||
          keys.length > max ||
          new Set(keys).size !== keys.length
        )
          throw Error(
            multi
              ? "INVALID_SELECTION: Supply 1 to " + max + " distinct keys."
              : "KEY_REQUIRED: Supply a texture key.",
          );
        const items = keys.map((key) => catalog.info(key));
        if (p.action === "preview") {
          image = comparison(keys.length, (i) =>
            decodePng(catalog.bytes(keys[i])),
          );
          return {
            ...head,
            items: items.map((item, i) => ({ ...item, position: i + 1 })),
          };
        }
        if (p.action === "info") return { ...head, items };
        return { ...head, items: await extract(ctx, catalog, items, signal) };
      };
      const details = await data();
      const content = [
        { type: "text" as const, text: "PASS " + JSON.stringify(details) },
        ...(image ? [image] : []),
      ];
      return {
        content,
        details,
        structuredContent: { ...details, ...(image ? { image } : {}) },
      };
    },
  });
}
