import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { readState } from "./game-paths.ts";
import { replaceArt } from "./art.ts";
import { structurePaths, coordinates } from "./structure.ts";
import { capture, findBrowser } from "./structure-preview.ts";
import { chatLink } from "./delivery-links.ts";

type Request = {
  action?: string;
  world?: string;
  dimension?: string;
  from?: number[];
  to?: number[];
  out?: string;
};
type World = {
  id: string;
  name: string;
  version: string;
  dataVersion: number;
  dimensions: string[];
  player?: number[];
  playerDimension?: string;
  spawn?: number[];
};
type Area = {
  world: string;
  dimension: string;
  origin: number[];
  size: number[];
  blocks: number;
  chunks: number;
  blockEntities: number;
  materials: Record<string, number>;
  missing: { x: number; z: number; reason: string }[];
  base64?: string;
};
type Result = { worlds: World[]; issues: string[] } | Area;
type Image = { type: "image"; mimeType: "image/png"; data: string };

function reply(message: string, data: object = {}, image?: Image) {
  const content = [
    { type: "text" as const, text: message },
    ...(image ? [image] : []),
  ];
  return {
    content,
    structuredContent: { message, ...data, ...(image ? { image } : {}) },
    details: data,
  };
}

export async function inspectWorld(
  ctx: ExtensionContext,
  p: Request,
  signal?: AbortSignal,
) {
  const action = p.action ?? "list";
  if (!["list", "region", "preview", "extract"].includes(action))
    throw Error("WORLD_ACTION: Choose list, region, preview or extract.");
  if (p.out !== undefined && action !== "extract")
    throw Error("WORLD_OUTPUT: Only extract accepts an NBT output path.");
  const state = readState(ctx.cwd);
  const { gameDir, launcherRoot } = state.binding ?? state;
  const roots: Record<string, string> = {};
  if (gameDir && isAbsolute(gameDir)) roots.instance = resolve(gameDir);
  if (
    launcherRoot &&
    isAbsolute(launcherRoot) &&
    resolve(launcherRoot) !== roots.instance
  )
    roots.launcher = resolve(launcherRoot);
  if (!Object.keys(roots).length)
    return reply(
      "FAIL: No recorded instance or launcher root.\nNEXT: Check the workspace selection with try_set_game_dir.",
    );
  let from: number[] | undefined, to: number[] | undefined;
  const dimension = (p.dimension ?? "overworld").replace(/^minecraft:/, "");
  if (action !== "list") {
    if (
      !p.world ||
      !/^(instance|launcher)\/[^/\\]+$/.test(p.world) ||
      /\/\.{1,2}$/.test(p.world)
    )
      throw Error(
        "WORLD_ID: Supply a world ID from list, including its source.",
      );
    if (!["overworld", "the_nether", "the_end"].includes(dimension))
      throw Error("WORLD_DIMENSION: Use overworld, the_nether or the_end.");
    const a = p.from,
      b = p.to;
    if (!coordinates(a) || !coordinates(b))
      throw Error(
        "WORLD_CORNERS: Supply from and to as integer world coordinates [x, y, z].",
      );
    from = a.map((n, i) => Math.min(n, b[i]));
    to = a.map((n, i) => Math.max(n, b[i]));
    const size = to.map((n, i) => n - from![i] + 1);
    // Lodestone keeps the selected cells in memory. Keep host and WebGL work bounded.
    if (size[0] * size[1] * size[2] > 2097152 || size[0] * size[2] > 262144)
      throw Error(
        "WORLD_AREA: Select a smaller region, up to 2097152 cells and 262144 horizontal columns per snapshot.",
      );
    if (
      from[1] < (dimension === "overworld" ? -64 : 0) ||
      to[1] > (dimension === "overworld" ? 319 : 255)
    )
      throw Error(
        "WORLD_HEIGHT: Use Y from -64 to 319 in the overworld or 0 to 255 in the other vanilla dimensions.",
      );
  }
  const options = {
    roots,
    action,
    dimension,
    from,
    to,
    world: action === "list" ? undefined : p.world,
  };
  const reader = fileURLToPath(
    new URL("../../tools/structure/world.mjs", import.meta.url),
  );
  const { stdout } = await promisify(execFile)(
    process.versions.electron ? "node" : process.execPath,
    [reader, JSON.stringify(options)],
    { cwd: ctx.cwd, windowsHide: true, signal, maxBuffer: 64 * 1024 * 1024 },
  ).catch((error) => {
    signal?.throwIfAborted();
    throw Error(
      "WORLD_READ: Cannot read this selection. Check Node.js and try a smaller area. " +
        (error.code ?? ""),
    );
  });
  const result = JSON.parse(stdout) as Result;
  if ("worlds" in result) {
    const { worlds, issues } = result;
    const scope = Object.entries(roots)
      .map(([key, path]) => key + "=" + path + "/saves")
      .join(" | ");
    if (action === "list") {
      const lines = worlds.map((w) =>
        [
          w.id,
          w.name,
          w.version,
          w.dimensions.join(",") || "no regions",
          w.player && "player [" + w.player + "] " + (w.playerDimension ?? ""),
          w.spawn && "spawn [" + w.spawn + "]",
        ]
          .filter(Boolean)
          .join(" | "),
      );
      const status = issues.length
        ? worlds.length
          ? "PARTIAL"
          : "FAIL"
        : "PASS";
      return reply(
        [
          status + ": " + worlds.length + " worlds | " + scope,
          ...lines.slice(0, 70),
          ...(lines.length > 70
            ? ["Showing first 70. See worlds for all results."]
            : []),
          ...(issues.length
            ? [
                "Unreadable: " + issues.slice(0, 8).join(", "),
                "NEXT: Check access to these saves and their level.dat files.",
              ]
            : []),
        ].join("\n"),
        result,
      );
    }
    if (!worlds.length)
      return reply(
        issues.length
          ? "FAIL: Cannot read " +
              issues[0] +
              ".\nNEXT: Check the save and its level.dat file."
          : "WARN: No match for " + p.world + " in " + scope + ".",
      );
    const w = worlds[0];
    if (w.dataVersion !== 3955)
      return reply(
        "FAIL: " +
          w.id +
          " has DataVersion " +
          w.dataVersion +
          ".\nNEXT: Choose a Java Edition 1.21.1 save (3955).",
      );
    return reply(
      "FAIL: No " +
        dimension +
        " region directory in " +
        w.id +
        ".\nNEXT: Select an available dimension from list.",
    );
  }
  const { base64, ...area } = result;
  const {
    world,
    missing,
    chunks,
    origin,
    size,
    materials,
    blocks,
    blockEntities,
  } = area;
  const summary =
    world +
    " | " +
    dimension +
    " | [" +
    origin +
    "] to [" +
    to +
    "] | " +
    size.join("x") +
    " | " +
    chunks +
    " complete chunks | " +
    blocks +
    " non-air blocks | " +
    blockEntities +
    " block entities";
  const common = Object.entries(materials)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 18)
    .map(([id, n]) => id + " " + n)
    .join(", ");
  if (missing.length) {
    const gaps = missing
      .slice(0, 12)
      .map((c) => "[" + c.x + "," + c.z + "] " + c.reason)
      .join(", ");
    return reply(
      (chunks ? "PARTIAL" : "FAIL") +
        ": " +
        summary +
        "\n" +
        common +
        "\n" +
        missing.length +
        " unavailable chunks (X,Z): " +
        gaps +
        ". No snapshot created.\nNEXT: Choose complete chunks only. Each chunk covers 16 by 16 blocks.",
      area,
    );
  }
  const message = "PASS: " + summary + "\n" + common;
  if (action === "region") return reply(message, area);
  if (!base64) throw Error("WORLD_SNAPSHOT: No terrain data returned.");
  if (action === "preview") {
    if (!blocks)
      return reply("PASS: " + summary + " | No visible blocks.", area);
    const browser = findBrowser();
    if (!browser)
      return reply(
        "PARTIAL: " +
          summary +
          "\nNEXT: Check Chrome or Edge for the terrain image.",
        area,
      );
    const bytes = await capture(browser, base64, { input: world }, signal);
    return reply(message, area, {
      type: "image",
      mimeType: "image/png",
      data: bytes.toString("base64"),
    });
  }
  const { file, display } = await structurePaths(ctx);
  // A stable basename distinguishes selections without putting save names in paths.
  const key = createHash("sha256")
    .update(JSON.stringify([world, dimension, origin, size]))
    .digest("hex")
    .slice(0, 12);
  const target = file(p.out ?? ".preview/terrain-" + key + ".nbt", ".nbt");
  await replaceArt(target, Buffer.from(base64, "base64"));
  const path = display(target);
  return reply(
    message + "\nTerrain: " + path + "\n" + chatLink(path, "Terrain snapshot"),
    { ...area, path },
  );
}
