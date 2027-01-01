import { readFile } from "node:fs/promises";
import { basename, extname, relative, resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { JsonObject } from "@earendil-works/pi-ai";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { safe } from "./runtime-files.ts";
import { artDirectory, replaceArt } from "./art.ts";
import { isWithinDirectory } from "./grid-artist-write-guard.ts";
import { chatLink, pageLink } from "./delivery-links.ts";
import {
  siteMarkup,
  siteText,
  type Placement,
  type SiteOptions,
} from "./structure-site.ts";

export function coordinates(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every(Number.isSafeInteger)
  );
}

export async function structurePaths(ctx: ExtensionContext, allowParent = false) {
  const { workspace, mod } = await artDirectory(
    ctx,
    "Structures require a mod session.",
    !allowParent,
  );
  const display = (path: string) =>
    relative(workspace, path).split(sep).join("/");
  function file(raw: string, ext: string) {
    const path = raw.replaceAll("\\", "/");
    const target = resolve(
      /^(?:\.\/)*your_mods\//i.test(path) ? workspace : mod,
      path,
    );
    if (
      !isWithinDirectory(mod, target) ||
      extname(target).toLowerCase() !== ext
    )
      throw Error(
        "STRUCTURE_PATH: Use a " + ext + " path inside " + display(mod) + ".",
      );
    try {
      safe(target);
    } catch {
      throw Error(
        "STRUCTURE_PATH: Use a direct path without links inside " +
          display(mod) +
          ".",
      );
    }
    return target;
  }
  return { workspace, mod, display, file };
}
export function paletteError(count: number) {
  return Error("STRUCTURE_PALETTE: Use a palette index from 0 to " + (count - 1) + ".");
}

async function readStructure<T>(
  ctx: ExtensionContext,
  input: string,
  options?: object,
  site?: SiteOptions,
  palette?: number,
) {
  const { workspace, mod, display, file } = await structurePaths(
    ctx,
    options !== undefined || site?.preview === true,
  );
  const src = file(input, ".nbt");
  if (!safe(src)?.isFile())
    throw Error("STRUCTURE_FILE: Check the NBT file at " + display(src) + ".");
  if (
    (options && site !== undefined) ||
    site?.terrain !== undefined ||
    site?.at !== undefined ||
    site?.rotation !== undefined
  ) {
    if (!site?.terrain || !coordinates(site.at))
      throw Error(
        "STRUCTURE_SITE: Supply a terrain snapshot and an integer world position in at.",
      );
    const terrain = file(site.terrain, ".nbt");
    if (!safe(terrain)?.isFile())
      throw Error(
        "STRUCTURE_TERRAIN: Check the snapshot at " + display(terrain) + ".",
      );
    const rotation = site.rotation ?? 0;
    if (![0, 90, 180, 270].includes(rotation))
      throw Error("STRUCTURE_ROTATION: Use 0, 90, 180 or 270 degrees.");
    const { at, preview, view, camera, target } = site;
    options = {
      terrain,
      at,
      rotation,
      preview,
      view,
      camera,
      target,
      inspection: options,
    };
  }
  if (site?.preview && site.hide?.length) options = { ...options, hide: site.hide };
  if (palette !== undefined) options = { ...options, palette };
  const reader = fileURLToPath(
    new URL("../../tools/structure/read.mjs", import.meta.url),
  );
  const { stdout } = await promisify(execFile)(
    process.versions.electron ? "node" : process.execPath,
    [reader, src, ...(options ? [JSON.stringify(options)] : [])],
    { cwd: workspace, windowsHide: true, maxBuffer: 64 * 1024 * 1024 },
  );
  const parsed = JSON.parse(stdout) as T & {
    size: number[];
    error?: string;
    paletteCount?: number;
  };
  if (parsed.error === "STRUCTURE_PALETTE") throw paletteError(parsed.paletteCount!);
  if (parsed.error === "STRUCTURE_ENTITIES")
    throw Error("STRUCTURE_ENTITIES: Use a structure template without site.");
  if (parsed.error === "STRUCTURE_TERRAIN")
    throw Error(
      "STRUCTURE_TERRAIN: Use a terrain NBT from inspect_world extract or a simulation recipe.",
    );
  if (parsed.error)
    throw Error(
      parsed.error +
        ": Cannot read " +
        display(src) +
        ". Check access and use a Java Edition structure NBT file.",
    );
  return { src, input: display(src), display, file, mod, ...parsed };
}

export const openStructure = (
  ctx: ExtensionContext,
  input: string,
  site?: SiteOptions & { palette?: number },
) => readStructure<{ base64: string } & Placement>(ctx, input, undefined, site, site?.palette);

type Data = {
  origin?: number[];
  outside?: number;
  count: number;
  materials?: Record<string, number>;
  blockEntities?: number;
  entities?: {
    id: string;
    pos: number[];
    blockPos: number[];
    rotation?: number[];
    nbt?: JsonObject;
  }[];
  blockEntityData?: { pos: number[]; nbt: JsonObject }[];
  nbtTruncated?: boolean;
  runs?: { from: number[]; to: number[]; state: string }[];
  heightmap?: {
    from: number[];
    to: number[];
    origin?: number[];
    heights: (number | null)[][];
    blocks: (string | null)[][];
  };
  shown?: number;
  grid?: {
    columns: string;
    firstColumn: number;
    vertical: string;
    firstRow: number;
    rows: string[];
    legend: Record<string, string>;
  };
  access?: {
    reachableCount: number;
    targets: {
      position: number[];
      reachable: boolean;
      reason?: string;
      nearestReachable?: number[];
    }[];
    limitations: string[];
  };
  issue?: "RANGE" | "SLICE" | "REACHABILITY";
  reason?: string;
};

export async function inspectData(
  ctx: ExtensionContext,
  { site, palette, ...options }: { input: string; action?: string; site?: SiteOptions; palette?: number; includeNbt?: boolean },
) {
  if (options.action === "entities" && site)
    throw Error("STRUCTURE_ENTITIES: Use a structure template without site.");
  const {
    input,
    origin,
    outside,
    size,
    count,
    materials,
    entities,
    blockEntities,
    blockEntityData,
    nbtTruncated,
    runs,
    shown,
    grid,
    heightmap,
    issue,
    reason,
    access,
  } = await readStructure<Data>(
    ctx,
    options.input,
    {
      ...options,
      action: options.action ?? "summary",
    },
    site,
    palette,
  );
  let missing: string[] | undefined;
  if (materials) {
    // Only the preview checks Lodestone coverage. Vanilla properties come from the game.
    const reference = await readFile(
      new URL(
        "../../docs/structure/default-pack-block-states.md",
        import.meta.url,
      ),
      "utf8",
    );
    const pack = new Set(
      Array.from(reference.matchAll(/^### `(minecraft:\w+)`/gm), (m) => m[1]),
    );
    missing = Object.keys(materials).filter((id) => !pack.has(id));
  }
  return {
    input,
    origin,
    outside,
    size,
    count,
    materials,
    entities,
    blockEntities,
    blockEntityData,
    nbtTruncated,
    missing,
    runs,
    shown,
    grid,
    heightmap,
    issue,
    reason,
    access,
  };
}

const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export async function structureCard(
  ctx: ExtensionContext,
  p: { input: string; name: string; lang?: string } & SiteOptions,
) {
  const a = await openStructure(ctx, p.input, { ...p, preview: false });
  // Separate same-named files from different directories. Rebuilds keep the original card.
  const key = createHash("sha256").update(a.input).digest("hex").slice(0, 10);
  const path = a.file(".preview/structure-" + key + ".modpage.html", ".html");
  const old = safe(path) ? await readFile(path, "utf8") : "";
  const feedback =
    old.match(
      /<script[^>]*id="pi-page-feedback"[^>]*>[\s\S]*?<\/script>/i,
    )?.[0] || "";
  const [night, reset, tips, failed] =
    p.lang === "zh-CN"
      ? [
          "夜景",
          "重置视角",
          "拖动旋转 · 滚轮缩放 · Shift 拖动平移",
          "无法显示建筑，请检查 WebGL。",
        ]
      : p.lang === "zh-TW"
        ? [
            "夜景",
            "重設視角",
            "拖曳旋轉 · 滾輪縮放 · Shift 拖曳平移",
            "無法顯示建築，請檢查 WebGL。",
          ]
        : [
            "Night",
            "Reset view",
            "Drag to orbit · Scroll to zoom · Shift-drag to pan",
            "Cannot display the structure. Check WebGL.",
          ];
  const name = escape(p.name);
  const stats = a.size.join(" × ");
  const html = [
    '<!doctype html><html><head><meta charset="utf-8"><title>' +
      name +
      "</title>",
    "<style>.mc-scene{border-radius:14px;overflow:hidden;background:#132533;color:#e7f5f5}.mc-scene canvas{display:block;width:100%;height:clamp(300px,56vh,720px);touch-action:none;cursor:grab}.mc-scene footer{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px}.mc-scene small{margin-right:auto;color:#bcd5df}.mc-scene button{font:inherit;color:inherit;background:#2d4757;padding:6px 13px;border:0;border-radius:7px;cursor:pointer}.mc-scene button[aria-pressed=true]{background:#f5c780;color:#152e43}</style></head><body>",
    "<h1>" +
      name +
      "</h1><p>" +
      stats +
      " · " +
      escape(basename(a.src)) +
      "</p>",
    '<section class="mc-scene" data-mc-structure="' +
      a.base64 +
      '"' +
      (a.site
        ? ' data-site="' +
          escape(JSON.stringify(a.site)).replaceAll('"', "&quot;") +
          '"'
        : "") +
      ">",
    a.site ? siteMarkup(a.site, p.lang) : "",
    "<canvas></canvas><p hidden data-error>" +
      failed +
      "</p><footer><small>" +
      tips +
      "</small>",
    '<button type="button" data-view="night" aria-pressed="false">' +
      night +
      "</button>",
    '<button type="button" data-view="reset">' +
      reset +
      "</button></footer></section>",
    feedback,
    "</body></html>",
  ].join("\n");
  await replaceArt(path, html);
  const details = {
    path: a.display(path),
    input: a.input,
    size: a.size,
    stats: a.stats,
  };
  const text = [
    "PASS: " + details.path + " | " + a.size.join("x") + siteText(a),
    chatLink(details.path, p.name),
    chatLink(a.input, basename(a.src)),
    "Final Mod Page: " +
      pageLink(basename(path), p.name) +
      " " +
      pageLink(
        relative(resolve(a.mod, ".preview"), a.src).split(sep).join("/"),
        basename(a.src),
      ),
  ].join("\n");
  return { content: [{ type: "text" as const, text }], details };
}
