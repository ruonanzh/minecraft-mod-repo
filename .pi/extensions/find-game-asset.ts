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
import { comparison } from "../lib/asset-sheet.ts";
import { decodePng } from "../lib/png.ts";
import { resolve as resolveModel } from "../../vendor/minecraft-model/render.js";
import { renderStaticModel } from "../lib/model-preview.ts";
import { pathResult, PathIssue } from "../lib/game-paths.ts";

type Catalog = ReturnType<typeof vanillaAssets>;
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
  pi.registerTool({
    name: "find_game_asset",
    label: "Find Minecraft textures and models",
    description:
      "Search vanilla textures and models by Chinese name, English name or resource key. Preview static models or extract their JSON files and textures.",
    promptSnippet:
      "Find, preview and extract vanilla textures and models from the bound client.",
    promptGuidelines: [
      "find_game_asset uses keys like item/apple or block/oak_log. Use search for textures and search_model for models. In Code Mode show preview images with image(result.image).",
      "find_game_asset takes a model key for model (face references), preview_model (four views) or extract_model (original JSON, parents and textures). Only extract, batch and extract_model write to .preview/vanilla/ in the bound mod.",
    ],
    parameters: Type.Object({
      action: Type.Union([
        Type.Literal("search"),
        Type.Literal("search_model"),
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
          description: "Search name, filename or resource key. Up to 20 hits.",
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
            "Texture key for info or extract. Model or block state key for model, preview_model or extract_model.",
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
        ? "Local vanilla textures and models."
        : "No local Simplified Chinese names. Search by English name or resource key.";
      const head = { status: "PASS", message, version, chinese };
      let image: ReturnType<typeof comparison> | undefined;
      const data = async () => {
        if (p.action === "search" || p.action === "search_model") {
          if (!p.query?.trim() && !p.type?.trim())
            throw Error("SEARCH_REQUIRED: Supply query or type.");
          const search =
            p.action === "search" ? catalog.search : catalog.searchModels;
          return { ...head, items: search(p.query ?? "", p.type) };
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
          const read = (path: string) => {
            const bytes = catalog.resource(path);
            return bytes && JSON.parse(bytes.toString("utf8"));
          };
          const missing = new Set<string>();
          const m = resolveModel(
            read("assets/minecraft/models/" + model.key + ".json"),
            read,
          );
          const png = renderStaticModel(m, catalog.resource, missing);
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
          text: details.status + " " + JSON.stringify(details),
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
