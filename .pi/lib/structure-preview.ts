import { spawn } from "node:child_process";
import { once } from "node:events";
import type { Readable, Writable } from "node:stream";
import { existsSync } from "node:fs";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chatLink } from "./delivery-links.ts";
import { replaceArt } from "./art.ts";
import { openStructure } from "./structure.ts";
import { siteText, type SiteOptions } from "./structure-site.ts";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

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
  input: string;
  out?: string;
  camera?: number[];
  target?: number[];
  lighting?: string;
};
export async function capture(
  browser: string,
  base64: string,
  p: Options,
  signal?: AbortSignal,
) {
  const viewer = await readFile(
    new URL("../../editors/minecraft_mod_page/structure.js", import.meta.url),
    "utf8",
  );
  const settings = JSON.stringify({
    camera: p.camera,
    target: p.target,
    lighting: p.lighting,
  });
  const expression =
    viewer +
    "\n;(async()=>{const root=document.body;root.dataset.mcStructure=" +
    JSON.stringify(base64) +
    ";root.dataset.viewOptions=" +
    JSON.stringify(settings) +
    ';const c=document.createElement("canvas");c.width=1024;c.height=768;root.append(c);await window.mountMinecraftStructure(root);return c.toDataURL()})()';
  const dir = await mkdtemp(join(tmpdir(), "mc-structure-"));
  // A private browser pipe needs no listener, HTTP server or page navigation.
  const child = spawn(
    browser,
    [
      "--headless",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
      "--enable-unsafe-swiftshader",
      "--user-data-dir=" + dir,
      "--remote-debugging-pipe",
      "about:blank",
    ],
    {
      stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
      windowsHide: true,
    },
  );
  const closed = once(child, "exit").catch(() => {});
  const input = child.stdio[3] as Writable,
    output = child.stdio[4] as Readable;
  input.on("error", () => child.kill());
  const stop = () => child.kill();
  const timeout = setTimeout(stop, 60000);
  signal?.addEventListener("abort", stop, { once: true });
  let seq = 0,
    buffer = "";
  const stream = output.setEncoding("utf8")[Symbol.asyncIterator]();
  async function send(method: string, params: object = {}, sessionId?: string) {
    input.write(
      JSON.stringify({ method, params, id: ++seq, sessionId }) + "\0",
    );
    for (;;) {
      const end = buffer.indexOf("\0");
      if (end < 0) {
        const chunk = await stream.next();
        if (chunk.done)
          throw Error(
            "STRUCTURE_RENDER: Browser stopped. Check WebGL support.",
          );
        buffer += chunk.value;
        continue;
      }
      const reply = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (reply.id !== seq) continue;
      if (reply.error) throw Error("STRUCTURE_RENDER: " + reply.error.message);
      return reply.result;
    }
  }
  try {
    signal?.throwIfAborted();
    const { targetId } = await send("Target.createTarget", {
      url: "about:blank",
    });
    const { sessionId } = await send("Target.attachToTarget", {
      targetId,
      flatten: true,
    });
    const response = await send(
      "Runtime.evaluate",
      { expression, awaitPromise: true, returnByValue: true },
      sessionId,
    );
    const data = response.result?.value;
    if (!data)
      throw Error(
        "STRUCTURE_RENDER: " +
          (response.exceptionDetails?.exception?.description?.split("\n")[0] ||
            "No image. Check browser WebGL support."),
      );
    return Buffer.from(data.split(",")[1], "base64");
  } finally {
    output.resume();
    if (!child.killed && input.writable)
      input.write(
        JSON.stringify({ id: ++seq, method: "Browser.close" }) + "\0",
      );
    await closed;
    clearTimeout(timeout);
    signal?.removeEventListener("abort", stop);
    await rm(dir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  }
}
export async function previewStructure(
  ctx: ExtensionContext,
  p: Options,
  signal?: AbortSignal,
) {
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
  const png = await capture(browser, a.base64, p, signal);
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
    siteText(a) +
    (out ? "\n" + chatLink(a.display(out), "Preview") : "");
  return {
    content: [{ type: "text" as const, text: message }, image],
    structuredContent: { message, image },
    details: {
      input: a.input,
      size: a.size,
      out: out && a.display(out),
      stats: a.stats,
    },
  };
}
