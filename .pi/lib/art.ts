import { mkdir, readFile, writeFile, rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, resolve, extname } from "node:path";
import { boundModDirectory } from "./bound-mod.ts";
import { readParentMod, isWithinDirectory } from "./grid-artist-write-guard.ts";
import { safe } from "./runtime-files.ts";
import { parseSpriteSheet, renderSprite } from "./png-sprite-grid.ts";
import { MAX_IMAGE_PIXELS, decodePng, encodePng } from "./png.ts";
import { artView, type View } from "./art-views.ts";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

export async function artFiles(ctx: ExtensionContext, delivery = false) {
  const parent = ctx.sessionManager.getHeader()?.parentSession;
  const entries = ctx.sessionManager.getEntries();
  const local = entries.some(
    (e) =>
      e.type === "custom" &&
      (e.customType === "mod" || e.customType === "game-helper"),
  );
  if (parent && !local && delivery) throw Error("ART_PARENT_REQUIRED");
  const { workspace, mod } = await boundModDirectory(
    ctx.cwd,
    parent && !local
      ? [
          {
            type: "custom",
            customType: "mod",
            data: { modPath: await readParentMod(parent) },
          },
        ]
      : entries,
    "Art requires a mod session.",
  );
  function path(input: string, extension: string) {
    const target = resolve(workspace, input);
    if (
      !isWithinDirectory(mod, target) ||
      extname(target).toLowerCase() !== extension
    )
      throw Error("ART_PATH: " + input);
    const stat = safe(target);
    if (stat && (!stat.isFile() || stat.size > 32 * 1024 * 1024))
      throw Error("ART_FILE: " + input);
    return target;
  }
  async function png(input: string) {
    return decodePng(await readFile(path(input, ".png")));
  }
  async function faces(p: { top?: string; right?: string }) {
    return {
      top: p.top ? await png(p.top) : undefined,
      right: p.right ? await png(p.right) : undefined,
    };
  }
  return { workspace, mod, path, png, faces };
}
export async function replaceArt(target: string, data: Buffer | string) {
  await mkdir(dirname(target), { recursive: true });
  safe(target);
  const temp = target + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temp, data, { flag: "wx" });
    await rename(temp, target);
  } finally {
    await rm(temp, { force: true });
  }
}
export type Preview = {
  input: string;
  view?: View;
  scale?: number;
  out?: string;
  sprite?: string;
  top?: string;
  right?: string;
};
export async function preview(ctx: ExtensionContext, p: Preview) {
  const files = await artFiles(ctx);
  const view = p.view ?? "zoom";
  async function source() {
    if (p.input.toLowerCase().endsWith(".png")) {
      if (p.out || p.sprite) throw Error("SPRITE_INPUT_REQUIRED");
      return files.png(p.input);
    }
    const grid = await readFile(files.path(p.input, ".sprite"), "utf8");
    try {
      const { sprites } = parseSpriteSheet(grid, p.input);
      const block = p.sprite
        ? sprites.find((s) => s.name === p.sprite)
        : sprites.length === 1
          ? sprites[0]
          : undefined;
      if (!block) throw Error("Select a sprite by name.");
      if (block.width * block.height > MAX_IMAGE_PIXELS)
        throw Error("Image too large.");
      return renderSprite(block, block.palette);
    } catch (e) {
      throw Error("SPRITE: " + String(e));
    }
  }
  const image = await source();
  const data = encodePng(
    artView(image, view, p.scale, await files.faces(p)),
  ).toString("base64");
  if (p.out) await replaceArt(files.path(p.out, ".png"), encodePng(image));
  return { data, width: image.width, height: image.height, view };
}
