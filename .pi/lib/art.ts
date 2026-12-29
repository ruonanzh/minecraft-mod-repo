import { mkdir, readFile, writeFile, rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import {
  dirname,
  resolve,
  extname,
  relative,
  sep,
  isAbsolute,
} from "node:path";
import { boundModDirectory } from "./bound-mod.ts";
import { isWithinDirectory, readParentMod } from "./grid-artist-write-guard.ts";
import { safe } from "./runtime-files.ts";
import { parseSpriteSheet, renderSprite } from "./png-sprite-grid.ts";
import { MAX_IMAGE_PIXELS, decodePng, encodePng } from "./png.ts";
import { agentArtView, type View } from "./art-views.ts";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

export async function artDirectory(
  ctx: ExtensionContext,
  message: string,
  delivery = false,
) {
  const entries = ctx.sessionManager.getEntries();
  const local = entries.some(
    (e) =>
      e.type === "custom" &&
      (e.customType === "mod" || e.customType === "game-helper"),
  );
  if (local || delivery) return boundModDirectory(ctx.cwd, entries, message);
  const modPath = await readParentMod(
    ctx.sessionManager.getHeader?.()?.parentSession,
  );
  return boundModDirectory(
    ctx.cwd,
    [{ type: "custom", customType: "mod", data: { modPath } }],
    message,
  );
}

async function boundArtFiles(ctx: ExtensionContext, delivery: boolean) {
  const { workspace, mod } = await artDirectory(
    ctx,
    "Art requires a mod session.",
    delivery,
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
  return { workspace, mod, path };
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
export async function artFiles(
  ctx: ExtensionContext,
  previewParams?: Preview,
  delivery = false,
) {
  const files = await boundArtFiles(ctx, delivery);
  const display = (path: string) =>
    relative(files.workspace, path).split(sep).join("/");
  const root = display(files.mod);
  type Field = "input" | "out" | "top" | "right" | "mask";
  async function access<T>(
    field: Field,
    raw: string,
    action: (target: string) => Promise<T>,
  ) {
    // Reserve your_mods for workspace paths, even when the named mod is missing.
    const path = raw.replaceAll("\\", "/");
    const base = /^(?:\.\/+)*your_mods(?:\/|$)/i.test(path)
      ? files.workspace
      : files.mod;
    // ctx.cwd may use the Windows short name of the real workspace.
    const target =
      isAbsolute(path) && isWithinDirectory(ctx.cwd, path)
        ? resolve(files.workspace, relative(ctx.cwd, path))
        : resolve(base, path);
    const name = display(target);
    const extension = extname(target).toLowerCase();
    const acceptsGrid = field === "input" && previewParams !== undefined;
    const grid = acceptsGrid && extension === ".sprite";
    const expected = acceptsGrid ? ".sprite or .png" : ".png";
    const example = ".preview/icon" + (grid ? ".sprite" : ".png");
    const hint = "Use " + example + " or " + root + "/" + example + ".";
    function fail(code: string, reason: string, next: string): never {
      throw Error(
        `${code}: ${field} ${JSON.stringify(raw)} ${reason}\nNEXT: ${next}`,
      );
    }
    if (!isWithinDirectory(files.mod, target))
      fail("ART_PATH", "is outside the bound mod " + root + ".", hint);
    if (!grid && extension !== ".png")
      fail("ART_PATH", "requires a " + expected + " path.", hint);
    if (
      acceptsGrid &&
      !grid &&
      (previewParams.out !== undefined || previewParams.sprite !== undefined)
    )
      fail(
        "SPRITE_INPUT_REQUIRED",
        "is a PNG. Only grids support out and sprite.",
        "Omit out and sprite or select a .sprite input.",
      );
    try {
      return await action(files.path(target, extension));
    } catch (e) {
      const err = e as NodeJS.ErrnoException;
      if (err.message === "REDIRECTED_RUNTIME_PATH")
        fail(
          "ART_PATH",
          "uses a symbolic link or junction.",
          "Choose a direct path inside " + root + ".",
        );
      if (err.message.startsWith("ART_FILE:"))
        fail(
          "ART_FILE",
          "is a directory, special file or larger than 32 MiB.",
          "Choose a regular file up to 32 MiB.",
        );
      if (err.code === "ENOENT")
        fail(
          "ART_NOT_FOUND",
          "was not found at " + name + ".",
          "Check the filename and directory under " + root + ".",
        );
      if (err.code === "EACCES" || err.code === "EPERM" || err.code === "EBUSY")
        fail(
          "ART_ACCESS",
          "cannot access " + name + " (" + err.code + ").",
          "Check permissions and close any program locking the file.",
        );
      if (err.code === "ENOTDIR")
        fail("ART_PATH", "has a parent that is not a directory.", hint);
      if (err.code)
        fail(
          "ART_FILE",
          "failed at " + name + " (" + err.code + ").",
          "Check the path and filesystem access under " + root + ".",
        );
      if (field !== "out" && !grid)
        fail(
          "ART_PNG",
          "cannot decode " + name + ": " + err.message,
          "Use a noninterlaced indexed, grayscale, grayscale-alpha, 8-bit RGB or 8-bit RGBA PNG.",
        );
      throw e;
    }
  }
  const png = (target: string) => readFile(target).then(decodePng);
  async function faces(p: { top?: string; right?: string }) {
    return {
      top: p.top === undefined ? undefined : await access("top", p.top, png),
      right:
        p.right === undefined ? undefined : await access("right", p.right, png),
    };
  }
  return { ...files, access, display, png, faces };
}

export async function preview(ctx: ExtensionContext, p: Preview) {
  const { access, display, png, faces } = await artFiles(ctx, p);
  const view = p.view ?? "zoom";
  let input = "";
  let out: string | undefined;
  async function source() {
    const source = await access("input", p.input, async (target) => {
      input = display(target);
      if (input.toLowerCase().endsWith(".png")) {
        return png(target);
      }
      return readFile(target, "utf8");
    });
    if (typeof source !== "string") return source;
    try {
      const { sprites } = parseSpriteSheet(source, input);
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
    agentArtView(image, view, p.scale, await faces(p)),
  ).toString("base64");
  if (p.out !== undefined)
    await access("out", p.out, async (target) => {
      await replaceArt(target, encodePng(image));
      out = display(target);
    });
  return { data, input, out, width: image.width, height: image.height, view };
}
