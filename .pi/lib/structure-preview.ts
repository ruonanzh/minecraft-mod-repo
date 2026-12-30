import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createPreviewBrowser } from "./structure-browser.ts";
import { chatLink } from "./delivery-links.ts";
import { replaceArt } from "./art.ts";
import { coordinates, openStructure } from "./structure.ts";
import { siteText, type SiteOptions } from "./structure-site.ts";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

export function findBrowser() {
  const paths =
    process.platform === "win32"
      ? [
          process.env.ProgramFiles,
          process.env["ProgramFiles(x86)"],
          process.env.LOCALAPPDATA,
        ].flatMap((dir) =>
          dir
            ? [
                join(dir, "Google/Chrome/Application/chrome.exe"),
                join(dir, "Microsoft/Edge/Application/msedge.exe"),
              ]
            : [],
        )
      : [
          "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
          "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
          "/Applications/Chromium.app/Contents/MacOS/Chromium",
          "/usr/bin/chromium",
          "/usr/bin/google-chrome",
        ];
  return paths.find((p) => existsSync(p));
}

type Options = SiteOptions & {
  palette?: number;
  input: string;
  out?: string;
  lighting?: string;
};

const sessions = new WeakMap<
  ExtensionContext["sessionManager"],
  { engine: ReturnType<typeof createPreviewBrowser>; images: Map<string, Buffer> }
>();

export function registerPreviewCleanup(pi: ExtensionAPI) {
  // The host may exit before the idle timer runs. Keep saved renders between turns.
  pi.on?.("agent_end", (_event, ctx) =>
    sessions.get(ctx.sessionManager)?.engine.close(),
  );
  pi.on?.("session_shutdown", async (_event, ctx) => {
    const session = sessions.get(ctx.sessionManager);
    sessions.delete(ctx.sessionManager);
    await session?.engine.close();
  });
}

export async function capture(
  ctx: ExtensionContext,
  browser: string,
  base64: string,
  p: Pick<Options, "camera" | "target" | "lighting">,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  let session = sessions.get(ctx.sessionManager);
  if (!session) {
    session = { engine: createPreviewBrowser(), images: new Map() };
    sessions.set(ctx.sessionManager, session);
  }
  const viewer = await readFile(
    new URL("../../editors/minecraft_mod_page/structure.js", import.meta.url),
    "utf8",
  );
  const settings = JSON.stringify({
    camera: p.camera,
    target: p.target,
    lighting: p.lighting ?? "day",
  });
  // The scene includes the rotated building and terrain. Save paths do not affect pixels.
  const key = createHash("sha256")
    .update(viewer)
    .update(base64)
    .update(settings)
    .digest("hex");
  const cached = session.images.get(key);
  if (cached) return { png: cached, reused: true };
  const expression =
    viewer +
    "\n;(async()=>{const root=document.body;root.dataset.mcStructure=" +
    JSON.stringify(base64) +
    ";root.dataset.viewOptions=" +
    JSON.stringify(settings) +
    ';const c=document.createElement("canvas");c.width=1024;c.height=768;root.append(c);await window.mountMinecraftStructure(root);return c.toDataURL()})()';
  const data = await session.engine.evaluate(browser, expression, signal);
  const png = Buffer.from(data.split(",")[1], "base64");
  session.images.set(key, png);
  if (session.images.size > 8)
    session.images.delete(session.images.keys().next().value!);
  return { png, reused: false };
}
export async function previewStructure(
  ctx: ExtensionContext,
  p: Options,
  signal?: AbortSignal,
) {
  if (p.hide !== undefined && (!Array.isArray(p.hide) ||
    p.hide.some((box) => !coordinates(box?.from) || !coordinates(box?.to))))
    throw Error("STRUCTURE_HIDE: Supply from and to as integer [x, y, z] corners for each box.");
  const a = await openStructure(ctx, p.input, { ...p, preview: true });
  const out = p.out === undefined ? undefined : a.file(p.out, ".png");
  const browser = findBrowser();
  if (!browser) {
    const message =
      "FAIL: No supported browser found.\nNEXT: Check the Chrome or Edge installation. The interactive card works without a separate browser.";
    return {
      content: [{ type: "text" as const, text: message }],
      structuredContent: { message } as { message: string },
      details: { reason: "BROWSER_MISSING" },
    };
  }
  const { png, reused } = await capture(
    ctx, browser, a.base64, { ...p, ...a.framing }, signal,
  );
  signal?.throwIfAborted();
  if (out) await replaceArt(out, png);
  const image = {
    type: "image" as const,
    mimeType: "image/png" as const,
    data: png.toString("base64"),
  };
  const message =
    "PASS: " +
    a.input +
    " | " +
    a.size.join("x") +
    " | " +
    (p.lighting || "day") +
    (p.hide?.length ? "\nCutaway preview only." : "") +
    (a.framing
      ? "\nCamera [" + a.framing.camera + "] | Target [" + a.framing.target + "]"
      : "") +
    (a.framing?.adjusted ? "\nCamera adjusted to reduce obstruction." : "") +
    (reused ? "\nReused PNG." : "") +
    siteText(a) +
    (out ? "\n" + chatLink(a.display(out), "Preview") : "");
  return {
    content: [{ type: "text" as const, text: message }, image],
    structuredContent: {
      message, image,
      ...(a.stats && { stats: a.stats, changes: a.changes ?? [] }),
    },
    details: {
      input: a.input,
      size: a.size,
      out: out && a.display(out),
      stats: a.stats,
      framing: a.framing,
      reused,
    },
  };
}
