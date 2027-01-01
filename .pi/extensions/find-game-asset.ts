import type {
  ExtensionAPI,
  ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { readFile } from "node:fs/promises";
import { join, extname } from "node:path";
import { artFiles, replaceArt } from "../lib/art.ts";
import { safe } from "../lib/runtime-files.ts";
import { serialize } from "../lib/proc.ts";
import { assetKey, vanillaAssets } from "../lib/asset-index.ts";
import { mergeHits } from "../lib/asset-search.ts";
import { comparison, renderable, searchSheet } from "../lib/asset-sheet.ts";
import { paletteParameter } from "../lib/structure-options.ts";
import { searchStructures, selectTemplates } from "../lib/structure-search.ts";
import { decodePng } from "../lib/png.ts";
import { renderStaticModel } from "../lib/model-preview.ts";
import { inspectEntityModel } from "../lib/entity-model.ts";
import { pathResult, PathIssue } from "../lib/game-paths.ts";

type Catalog = ReturnType<typeof vanillaAssets>;
function candidates(
  catalog: Catalog,
  terms: string[],
  type: string | undefined,
  models: boolean,
  preview: boolean,
  limit: number,
) {
  if (!models)
    return mergeHits(
      terms.map((q) => catalog.search(q, type, preview)),
      limit,
    );
  const groups = terms.map((q) => catalog.searchModels(q, type, preview));
  return mergeHits(
    groups,
    limit,
    preview
      ? ({ key }) => {
          // Item and block keys can resolve to the same geometry and textures.
          const m = catalog.model(key);
          return JSON.stringify([m.geometry, m.textures]);
        }
      : undefined,
  );
}

function textureFiles(keys: string[]) {
  return keys.flatMap((key) => {
    const path = "assets/minecraft/textures/" + key + ".png";
    return [path, path + ".mcmeta"];
  });
}
async function extract(
  ctx: ExtensionContext,
  catalog: Catalog,
  entries: string[],
  keepLayout: boolean,
  signal?: AbortSignal,
) {
  const files = await artFiles(ctx);
  const root = join(files.mod, ".preview", "vanilla", catalog.version);
  return serialize(root, async () => {
    const pending = [];
    const results = [];
    let total = 0;
    for (const entry of entries) {
      const output = keepLayout
        ? entry
        : entry.slice("assets/minecraft/textures/".length);
      const target = files.path(join(root, output), extname(entry));
      const data = catalog.resource(entry);
      total += data?.length ?? 0;
      if (total > 64 * 1024 * 1024)
        throw Error("BATCH_SIZE: Use fewer keys per batch.");
      const cached = !!safe(target);
      if (cached) {
        if (!data || !(await readFile(target)).equals(data))
          throw Error(
            "ASSET_CONFLICT: " +
              files.display(target) +
              " differs from the original. Move the edited copy to a new name.",
          );
      } else if (data) {
        pending.push({ path: target, data });
      }
      results.push({
        path: files.display(target),
        exists: !!data,
        cacheHit: !data || cached,
      });
    }
    signal?.throwIfAborted();
    for (const { path, data } of pending) await replaceArt(path, data);
    return results;
  });
}

export default function register(pi: ExtensionAPI) {
  const optionalPng = Type.Optional(
    Type.Object({
      type: Type.Literal("image"),
      data: Type.String(),
      mimeType: Type.Literal("image/png"),
    }),
  );
  pi.registerTool({
    name: "find_game_asset",
    label: "Find Minecraft textures, models and structure templates",
    description:
      "Search vanilla textures, models and structure templates by name or resource key. Preview and extract original assets.",
    promptSnippet:
      "Find, preview and extract vanilla textures, models and structure templates.",
    promptGuidelines: [
      "find_game_asset uses keys like item/apple or block/oak_log. Use search for textures and search_model for models. Both accept multiple terms in queries and return one numbered preview by default. In Code Mode use text(result.message) and, when present, image(result.image).",
      "For entity textures, use find_game_asset with search and type entity. Known textures include the entity ID and role. For known models, find_game_asset also returns the layer.",
      "For vanilla bones, use find_game_asset with entity_model. Read result.bones for parent paths, local pivots and initial rotations in degrees.",
      "Use find_game_asset with entity_model to see face directions, shared UVs and transparent pixel counts. The numbered model preserves texture transparency by default. In Code Mode, display image, uvMap and uvModel when present.",
      "find_game_asset takes a model key for model (face references), preview_model (four views) or extract_model (original JSON, parents and textures). Only extract, batch, extract_model and extract_structure write to .preview/vanilla/ in the bound mod.",
      "Use find_game_asset with search_structure to find vanilla templates by name, key or entity ID. Previews show blocks only. Use extract_structure to copy original NBT files with all palettes.",
    ],
    parameters: Type.Object({
      action: Type.Union([
        Type.Literal("search"),
        Type.Literal("search_model"),
        Type.Literal("entity_model"),
        Type.Literal("search_structure"),
        Type.Literal("extract_structure"),
        Type.Literal("preview_model"),
        Type.Literal("extract_model"),
        Type.Literal("info"),
        Type.Literal("model"),
        Type.Literal("preview"),
        Type.Literal("extract"),
        Type.Literal("batch"),
      ]),
      query: Type.Optional(
        Type.String({
          description:
            "One search term. Use queries for several names or resource keys.",
        }),
      ),
      queries: Type.Optional(
        Type.Array(Type.String(), {
          description:
            "Terms for search, search_model or search_structure. Each search term contributes its best match before ranking.",
        }),
      ),
      palette: paletteParameter,
      uvGuide: Type.Optional(
        Type.Union([Type.Literal("texture"), Type.Literal("geometry")], {
          description:
            "Optional. For entity_model, texture preserves transparency on the numbered model. Geometry shows all faces as solid. Defaults to texture.",
        }),
      ),
      preview: Type.Optional(
        Type.Boolean({
          description:
            "Searches include a numbered image by default. Set false for text only. For entity_model, false also hides all three previews.",
        }),
      ),
      limit: Type.Optional(
        Type.Integer({
          minimum: 1,
          maximum: 20,
          description:
            "Search previews default to 12 textures, 6 models or 4 structures. Up to 12 with a preview or 20 with preview disabled.",
        }),
      ),
      type: Type.Optional(
        Type.String({
          description:
            "Directory for search, such as item, block or entity. For search_model use block or item.",
        }),
      ),
      key: Type.Optional(
        Type.String({
          description:
            "Texture key for info or extract. Model or block state key for model, preview_model or extract_model. Template key for extract_structure. For entity_model, supply a vanilla ID or model layer. The layer defaults to main.",
        }),
      ),
      texture: Type.Optional(
        Type.String({
          description:
            "Optional vanilla texture key for entity_model. Defaults to a known texture for the layer.",
        }),
      ),
      keys: Type.Optional(
        Type.Array(Type.String(), {
          minItems: 1,
          maxItems: 200,
          description:
            "Preview up to 12 numbered textures or batch extract up to 200 textures or structure templates.",
        }),
      ),
    }),
    outputSchema: Type.Object(
      {
        status: Type.String(),
        message: Type.String(),
        bones: Type.Optional(Type.Array(Type.Object({}, { additionalProperties: true }))),
        items: Type.Optional(
          Type.Array(Type.Object({}, { additionalProperties: true })),
        ),
        image: optionalPng,
        uvMap: optionalPng,
        uvModel: optionalPng,
      },
      { additionalProperties: true },
    ),
    async execute(_id, p, signal, _update, ctx) {
      signal?.throwIfAborted();
      const ids = [p.query ?? "", ...(p.queries ?? [])];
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
      if (p.action === "entity_model") {
        const result = await inspectEntityModel(
          ctx.cwd,
          catalog,
          p.key ?? "",
          p.texture,
          p.preview !== false,
          signal,
          p.uvGuide,
        );
        const { image, uvMap, uvModel, details } = result;
        return {
          content: [
            { type: "text" as const, text: details.message },
            ...(image && uvMap && uvModel ? [image, uvMap, uvModel] : []),
          ],
          details,
          structuredContent: {
            ...details,
            ...(image ? { image, uvMap, uvModel } : {}),
          },
        };
      }
      const message = chinese
        ? "Local vanilla textures and models."
        : "No local Simplified Chinese names. Search by English name or resource key.";
      const head = { status: "PASS", message, version, chinese };
      const structures = p.action === "search_structure";
      const searching =
        p.action === "search" || p.action === "search_model" || structures;
      let image: ReturnType<typeof comparison> | undefined;
      const data = async () => {
        if (searching) {
          const terms = [
            ...new Set(
              [p.query ?? "", ...(p.queries ?? [])]
                .map(assetKey)
                .filter(Boolean),
            ),
          ];
          if (!terms.length && !p.type?.trim())
            throw Error("SEARCH_REQUIRED: Supply query, queries or type.");
          const models = p.action === "search_model";
          const preview = p.preview !== false;
          const limit =
            p.limit ?? (preview ? (structures ? 4 : models ? 6 : 12) : 20);
          const max = preview ? 12 : 20;
          if (!Number.isInteger(limit) || limit < 1 || limit > max)
            throw Error(
              "SEARCH_LIMIT: Supply a limit from 1 to " +
                max +
                (preview
                  ? ". Set preview to false for up to 20 results."
                  : "."),
            );
          if (structures) {
            const result = await searchStructures(
              ctx,
              catalog,
              ids,
              limit,
              preview,
              p.palette,
              signal,
            );
            image = result.image;
            return { ...head, ...result.details };
          }
          const items = candidates(
            catalog,
            terms.length ? terms : [""],
            p.type,
            models,
            preview,
            limit,
          );
          if (preview && items.length)
            image = searchSheet(catalog, items, models);
          const lines = [
            `PASS | Minecraft ${version} | ${items.length} ${models ? "models" : "textures"}`,
          ];
          if (!chinese) lines.push(message);
          if (!items.length)
            lines.push(
              models && preview
                ? "No matching static model with complete textures. Set preview to false to include other models."
                : "No matches for the supplied search terms and directory.",
            );
          else {
            lines.push(
              "#  Score  " + (models ? "Elements" : "Size") + "  Key  Name",
            );
            for (const item of items) {
              const size =
                "elements" in item
                  ? (item.elements ?? "-")
                  : item.width + "x" + item.height;
              lines.push(
                [
                  item.position,
                  item.score,
                  size,
                  item.key,
                  item.names.slice(0, 2).join(" / ") || "-",
                ].join("  ") +
                  ("entity" in item && item.entity
                    ? " | " +
                      item.entity +
                      " | " +
                      item.role +
                      (item.layer ? " | " + item.layer : "")
                    : ""),
              );
            }
          }
          return { ...head, items, message: lines.join("\n") };
        }
        if (p.action === "extract_structure") {
          const parts = await selectTemplates(
            catalog,
            p.keys ?? (p.key ? [p.key] : []),
          );
          const saved = await extract(
            ctx,
            catalog,
            parts.map(({ key }) => "data/minecraft/structure/" + key + ".nbt"),
            true,
            signal,
          );
          return {
            ...head,
            message: [
              "PASS | Minecraft " +
                version +
                " | Original structure templates with all palettes.",
              ...saved.map(
                ({ path, cacheHit }, i) =>
                  path +
                  " | palettes=" +
                  parts[i].palettes +
                  " | cacheHit=" +
                  cacheHit,
              ),
            ].join("\n"),
            items: parts.map(({ key, palettes, size }, i) => ({
              key,
              palettes,
              size,
              ...saved[i],
            })),
          };
        }
        if (p.action === "preview_model" || p.action === "extract_model") {
          const key = assetKey(p.key ?? "");
          if (!key)
            throw Error("KEY_REQUIRED: Supply an item or block model key.");
          const partial = (
            reason: string,
            next = "Use search_model to choose a complete model key.",
          ) => ({
            status: "PARTIAL",
            version,
            key,
            message: reason + " NEXT: " + next,
          });
          let model;
          try {
            model = catalog.model(key);
          } catch (e) {
            if (
              e instanceof Error &&
              /^(MISSING_MODEL|MODEL_CYCLE):/.test(e.message)
            )
              return partial(e.message);
            throw e;
          }
          if (model.missing.length)
            return partial(
              "Missing references for " +
                model.key +
                ": " +
                model.missing.join(", ") +
                ".",
            );
          const info = {
            ...head,
            key: model.key,
            chain: model.chain,
            elements: model.elements,
          };
          if (p.action === "extract_model") {
            const models = model.chain
              .filter((k) => !k.startsWith("builtin/"))
              .map((k) => "assets/minecraft/models/" + k + ".json");
            if (!models.length)
              return partial(model.key + " has no model JSON in the client.");
            const textures = new Set([
              ...Object.values(model.textures),
              ...model.faces.map((f) => f.texture),
            ]);
            const saved = await extract(
              ctx,
              catalog,
              [...models, ...textureFiles([...textures])],
              true,
              signal,
            );
            return {
              ...info,
              model: saved[0].path,
              files: saved.filter((f) => f.exists).map((f) => f.path),
              cacheHit: saved.every((f) => f.cacheHit),
            };
          }
          if (!model.elements)
            return partial(
              model.key + " has no static geometry.",
              "Use preview for a texture or select a model with elements.",
            );
          const missing = new Set<string>();
          const png = renderStaticModel(
            renderable(model),
            catalog.resource,
            missing,
          );
          if (missing.size)
            return partial(
              "Missing references for " +
                model.key +
                ": " +
                [...missing].join(", ") +
                ".",
            );
          image = {
            type: "image",
            mimeType: "image/png",
            data: png.toString("base64"),
          };
          return { ...info, view: "four" };
        }
        if (p.action === "model") {
          if (!p.key)
            throw Error("KEY_REQUIRED: Supply an item or block model key.");
          const { geometry, ...summary } = catalog.model(assetKey(p.key));
          return { ...head, ...summary };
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
        const saved = await extract(
          ctx,
          catalog,
          textureFiles(keys),
          false,
          signal,
        );
        return {
          ...head,
          items: items.map((item, i) => ({
            ...item,
            png: saved[2 * i].path,
            cacheHit: saved[2 * i].cacheHit && saved[2 * i + 1].cacheHit,
          })),
        };
      };
      const details = await data();
      const content = [
        {
          type: "text" as const,
          text:
            searching || p.action === "extract_structure"
              ? details.message
              : details.status + " " + JSON.stringify(details),
        },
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
