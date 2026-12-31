import { join } from "node:path";
import { readFileSync } from "node:fs";
import { checkGamePathsWithVersion } from "./game-paths.ts";
import { safe } from "./runtime-files.ts";
import { openZip } from "./zip.ts";
import { readPngSize } from "./png.ts";
import { rank } from "./asset-search.ts";
import { entityScore, entityTextures } from "./entity-textures.ts";

type Archive = ReturnType<typeof openZip>;
const base = "assets/minecraft/";
const models = base + "models/";
const textures = base + "textures/";
const states = base + "blockstates/";
type Names = Record<string, string>;
type Variant = {
  model: string;
  x?: number;
  y?: number;
  weight?: number;
  uvlock?: boolean;
};
type Condition = string | { [key: string]: Condition | Condition[] };
type State = {
  variants?: Record<string, Variant | Variant[]>;
  multipart?: { when?: Condition; apply: Variant | Variant[] }[];
};
type Face = { texture: string; tintindex?: number };
type Model = {
  parent?: string;
  textures?: Names;
  elements?: { name?: string; faces?: Record<string, Face> }[];
  overrides?: { model: string; predicate: Record<string, number> }[];
};

export const assetKey = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replaceAll("\\", "/")
    .replace(/^assets\/minecraft\//, "")
    .replace(/^minecraft:/, "")
    .replace(/^(textures|models)\//, "")
    .replace(/\.(png|json)$/, "");
function localJson(path: string) {
  const st = safe(path);
  if (!st?.isFile() || st.size > 32 * 1024 * 1024)
    throw Error("Invalid local language data");
  return readFileSync(path);
}
// The language pack is optional. Never fetch missing game resources.
function chinese(root: string, id: unknown): Names | undefined {
  if (typeof id !== "string" || !/^[-\w]+$/.test(id)) return;
  try {
    const dir = join(root, "assets");
    const index = JSON.parse(
      localJson(join(dir, "indexes", id + ".json")).toString("utf8"),
    );
    // The launcher uses the object ID as the filename, not a validation step.
    const hash = index.objects["minecraft/lang/zh_cn.json"].hash;
    if (typeof hash !== "string" || !/^[0-9a-f]{40}$/.test(hash)) return;
    const bytes = localJson(join(dir, "objects", hash.slice(0, 2), hash));
    return JSON.parse(bytes.toString("utf8"));
  } catch {
    return;
  }
}
function index(zip: Archive, version: string) {
  const paths = new Set(zip.names);
  const json = <T>(key: string): T =>
    JSON.parse(zip.read(key).toString("utf8"));
  const en = paths.has(base + "lang/en_us.json")
    ? json<Names>(base + "lang/en_us.json")
    : {};
  const modelCache = new Map<string, Model>();
  function modelData(key: string) {
    const cached = modelCache.get(key);
    if (cached) return cached;
    const model = json<Model>(models + key + ".json");
    modelCache.set(key, model);
    return model;
  }
  function variantsOf(key: string) {
    const path = states + key.slice(6) + ".json";
    if (!key.startsWith("block/") || !paths.has(path)) return [];
    const state = json<State>(path);
    const list = (when: Condition, v: Variant | Variant[]) =>
      [v].flat().map((row) => ({ ...row, when, model: assetKey(row.model) }));
    return [
      ...Object.entries(state.variants ?? {}).flatMap(([k, v]) => list(k, v)),
      ...(state.multipart ?? []).flatMap((row) =>
        list(row.when ?? "*", row.apply),
      ),
    ];
  }
  const keys = zip.names
    .filter((p) => p.startsWith(textures) && p.endsWith(".png"))
    .map((p) => p.slice(textures.length, -4));
  const available = new Set(keys);
  const modelNames = new Map<string, Set<string>>();
  for (const path of paths) {
    if (!path.startsWith(models) || !path.endsWith(".json")) continue;
    const key = path.slice(models.length, -5);
    modelNames.set(key, new Set([key.replace("/", ".minecraft.")]));
  }
  function resolve(key: string) {
    const chain: string[] = [],
      slots: Names = Object.create(null);
    let elements: Model["elements"], overrides: Model["overrides"];
    let current = key;
    while (current) {
      if (chain.includes(current) || chain.length >= 64)
        throw Error(
          "MODEL_CYCLE: parent cycle or excessive depth at " + current,
        );
      chain.push(current);
      if (current.startsWith("builtin/")) break;
      if (!paths.has(models + current + ".json"))
        throw Error(
          "MISSING_MODEL: " + current + ". Check the vanilla model key.",
        );
      const m = modelData(current);
      elements ??= m.elements;
      overrides ??= m.overrides;
      for (const [slot, value] of Object.entries(m.textures ?? {}))
        slots[slot] ??= value;
      current = m.parent ? assetKey(m.parent) : "";
    }
    const missing = new Set<string>();
    function follow(value: string) {
      const visited = new Set<string>();
      while (value.startsWith("#")) {
        if (visited.has(value))
          throw Error("MODEL_CYCLE: texture cycle at " + value);
        visited.add(value);
        const next = slots[value.slice(1)];
        if (!next) {
          missing.add(value);
          return value;
        }
        value = next;
      }
      const k = assetKey(value);
      if (!available.has(k)) missing.add(k);
      return k;
    }
    const textures = Object.fromEntries(
      Object.keys(slots).map((slot) => [slot, follow("#" + slot)]),
    );
    const faces = (elements ?? []).flatMap((element, i) =>
      Object.entries(element.faces ?? {}).map(([face, f]) => ({
        element: i,
        face,
        texture: follow(f.texture),
        ...(f.tintindex === undefined ? {} : { tintindex: f.tintindex }),
      })),
    );
    return {
      key,
      chain,
      elements: elements?.length ?? 0,
      geometry: elements ?? [],
      textures,
      faces,
      missing: [...missing],
      overrides: (overrides ?? []).map((o) => ({
        ...o,
        model: assetKey(o.model),
      })),
    };
  }
  function model(key: string) {
    const variants = variantsOf(key);
    const alternatives = [...new Set(variants.map((v) => v.model))];
    const primary = paths.has(models + key + ".json")
      ? key
      : (alternatives[0] ?? key);
    return {
      ...resolve(primary),
      requested: key,
      variants,
      alternatives: alternatives.filter((k) => k !== primary),
    };
  }
  const links = new Map<string, Set<string>>();
  const link = (k: string, translation: string) => {
    if (!available.has(k)) return;
    if (!links.has(k)) links.set(k, new Set());
    links.get(k)!.add(translation);
  };
  for (const k of keys) link(k, k.replace("/", ".minecraft."));
  const entities = entityTextures(keys, en, paths, json);
  function layerTexture(layer: string) {
    let first: string | undefined;
    let variant: string | undefined;
    for (const [key, info] of entities) {
      if (info.layer !== layer) continue;
      if (info.role === "base" || key === "entity/wolf/wolf") return key;
      if (info.role === "variant" || info.role === "wild") variant ??= key;
      first ??= key;
    }
    return variant ?? first;
  }
  for (const [key, { entity }] of entities) {
    link(key, "entity." + entity.replace(":", "."));
    const profession = /^entity\/(?:zombie_)?villager\/profession\/(\w+)$/.exec(
      key,
    );
    if (profession) link(key, "entity.minecraft.villager." + profession[1]);
  }
  for (const translation of Object.keys(en)) {
    const match = /^(item|block)\.minecraft\.([a-z0-9_]+)$/.exec(translation);
    if (!match) continue;
    const key = match[1] + "/" + match[2];
    const seen = new Set<string>();
    const queue = [key, ...variantsOf(key).map((v) => v.model)];
    for (const k of queue) {
      if (seen.has(k) || !paths.has(models + k + ".json")) continue;
      seen.add(k);
      modelNames.get(k)?.add(translation);
      try {
        const m = resolve(k);
        for (const v of [
          ...Object.values(m.textures),
          ...m.faces.map((f) => f.texture),
        ])
          link(v, translation);
        for (const o of m.overrides) queue.push(o.model);
      } catch {
        /* A broken model remains inspectable by key without breaking other lookups. */
      }
    }
  }
  const bytes = (k: string) => zip.read(textures + k + ".png");
  function metadata(k: string) {
    const path = textures + k + ".png.mcmeta";
    return paths.has(path) ? zip.read(path) : undefined;
  }
  function withLocale(zh?: Names) {
    function names(k: string, source = links) {
      return [
        ...new Set(
          [...(source.get(k) ?? [])]
            .flatMap((id) => [en[id], zh?.[id]])
            .filter((x): x is string => typeof x === "string"),
        ),
      ];
    }
    function relatedModels(k: string, q = "") {
      return [...(links.get(k) ?? [])]
        .filter(
          (id) =>
            !id.startsWith("entity.") &&
            (typeof en[id] === "string" || typeof zh?.[id] === "string"),
        )
        .sort(
          (a, b) =>
            Number([en[b]?.toLowerCase(), zh?.[b]].includes(q)) -
            Number([en[a]?.toLowerCase(), zh?.[a]].includes(q)),
        )
        .map((id) => id.replace(".minecraft.", "/"));
    }
    function info(key: string) {
      if (!available.has(key))
        throw Error(
          "MISSING_TEXTURE: " +
            key +
            ". Search the installed build for a valid texture key.",
        );
      return {
        key,
        models: relatedModels(key).slice(0, 8),
        names: names(key).slice(0, 12),
        ...entities.get(key),
        ...readPngSize(bytes(key)),
        metadata: paths.has(textures + key + ".png.mcmeta"),
      };
    }
    function search(query: string, type?: string, groupFrames = false) {
      const q = assetKey(query);
      const hits = [];
      for (const key of keys) {
        if (type && !key.startsWith(type + "/")) continue;
        const labels = names(key);
        let score = rank(q, key, labels);
        if (
          score === 99 &&
          !Array.from(links.get(key) ?? []).some((translation) => {
            const id = translation.replace(".minecraft.", "/");
            return (
              (en[translation]?.toLowerCase() === q ||
                zh?.[translation] === q) &&
              (key === id || key.startsWith(id + "_"))
            );
          })
        )
          score = 98;
        if (q && !q.includes("/") && key.startsWith("entity/")) {
          const entity = entities.get(key);
          const match = entity && entityScore(key, entity, q, labels);
          // Shared filenames such as banner/creeper rank below the creature.
          score = match ?? (entity ? score : Math.min(score, 95));
        }
        if (score) hits.push({ key, score });
      }
      hits.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
      // Keep a clock or compass from crowding other matches off the sheet.
      const seen = new Set<string>();
      const selected = [];
      for (const hit of hits) {
        if (groupFrames && hit.key.startsWith("item/")) {
          const family = hit.key.replace(/_\d+$/, "");
          if (
            family !== hit.key &&
            links.get(hit.key)?.has(family.replace("/", ".minecraft."))
          ) {
            if (seen.has(family)) continue;
            seen.add(family);
          }
        }
        selected.push(hit);
        if (selected.length === 20) break;
      }
      return selected.map((h) => ({
        ...info(h.key),
        models: relatedModels(h.key, q).slice(0, 8),
        score: h.score,
      }));
    }
    function searchModels(query: string, type?: string, staticOnly = false) {
      const q = assetKey(query);
      const hits = [];
      for (const key of modelNames.keys()) {
        if (type && !key.startsWith(type + "/")) continue;
        const labels = names(key, modelNames);
        const score = rank(q, key, labels);
        if (score) hits.push({ key, score, names: labels.slice(0, 12) });
      }
      hits.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
      const results = [];
      for (const hit of hits) {
        try {
          const m = resolve(hit.key);
          if (staticOnly && (!m.elements || m.missing.length)) continue;
          results.push({ ...hit, elements: m.elements, missing: m.missing });
        } catch {
          // One broken parent must not hide unrelated matches.
          if (staticOnly) continue;
          results.push({ ...hit, elements: null });
        }
        if (results.length === 20) break;
      }
      return results;
    }
    const resource = (path: string) =>
      paths.has(path) ? zip.read(path) : undefined;
    return {
      version,
      chinese: !!zh,
      structureNames: (key: string) =>
        ["filled_map." + key, "biome.minecraft." + key]
          .flatMap((id) => [en[id], zh?.[id]])
          .filter((name): name is string => typeof name === "string"),
      layerTexture,
      info,
      search,
      searchModels,
      resource,
      bytes,
      metadata,
      model,
    };
  }
  return withLocale;
}
// Reuse the launcher's existing client identity only to invalidate the read-only index.
let cache:
  { clientId: string; localized: ReturnType<typeof index> } | undefined;
export function vanillaAssets(cwd: string) {
  const { binding, launcherVersion: v } = checkGamePathsWithVersion(cwd);
  if (!cache || cache.clientId !== v.client.sha1)
    cache = {
      clientId: v.client.sha1,
      localized: index(openZip(v.clientJar), binding.minecraftVersion),
    };
  const id = (v.manifest.assetIndex as { id?: string } | undefined)?.id;
  return {
    ...cache.localized(chinese(binding.launcherRoot, id)),
    clientJar: v.clientJar,
    clientId: v.client.sha1,
  };
}
