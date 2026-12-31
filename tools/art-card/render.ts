import { readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { encodePng, decodePng } from "../../.pi/lib/png.ts";
import { artView } from "../../.pi/lib/art-views.ts";
import { entityModel } from "../../.pi/lib/entity-model.ts";
import { renderEntityModel } from "../../.pi/lib/entity-geometry.ts";
import { artFiles, replaceArt } from "../../.pi/lib/art.ts";
import { serialize } from "../../.pi/lib/proc.ts";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const css = `
.mc-art{max-width:880px;margin:16px auto;padding:clamp(12px,3vw,28px);background:#142021;color:#f4f6ed;font:15px/1.55 system-ui,sans-serif;border-radius:16px}
.mc-art header{font:600 12px monospace;color:#95e7c3;letter-spacing:2px}
.mc-art h1{font-size:25px;margin:10px 0;overflow-wrap:anywhere;color:inherit}
.mc-art section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,215px),1fr));gap:14px;margin:20px 0}
.mc-art figure{margin:0;min-width:0}
.mc-art figure div{background:repeating-conic-gradient(#273738 0 25%,#304244 0 50%) 0/24px 24px;height:225px;display:grid;place-items:center;border-radius:9px}
.mc-art img{image-rendering:pixelated;max-width:96%;max-height:216px}
.mc-art figure img{width:202px;object-fit:contain}
.mc-art section[data-skin] figure img{width:100%;height:100%;object-fit:contain}
.mc-art figure img[data-model]{display:block;width:min(100%,640px);max-width:100%;max-height:none;margin:12px auto 0;border-radius:9px}
.mc-art figcaption,.mc-art small{display:block;color:#bcceca;margin-top:6px;overflow-wrap:anywhere}
.mc-art textarea{box-sizing:border-box;width:100%;font:inherit;margin-top:8px;padding:10px;color:inherit;border:1px solid #617675;background:#0e191a;border-radius:8px}
`;
export type Card = {
  input: string;
  kind: "item" | "block" | "entity";
  entity?: string;
  name: string;
  id: string;
  lang?: string;
  note?: string;
  top?: string;
  right?: string;
  consumeFeedback?: boolean;
};
async function existing(target: string) {
  try {
    return await readFile(target, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw e;
  }
}
export async function render(
  ctx: ExtensionContext,
  p: Card,
  signal?: AbortSignal,
) {
  if (!/^[a-z0-9_-]{1,80}$/.test(p.id)) throw Error("ART_ID");
  const files = await artFiles(ctx, undefined, true);
  const target = files.path(
    join(files.mod, ".preview", "art-" + p.id + ".modpage.html"),
    ".html",
  );
  return serialize(target, async () => {
    const old = await existing(target);
    if (old && !old.includes('<main class="mc-art">'))
      throw Error("ART_CARD_CONFLICT");
    if (old.includes('id="pi-page-feedback"') && !p.consumeFeedback)
      throw Error("ART_FEEDBACK_PENDING");
    const { bytes, image, input } = await files.access(
      "input",
      p.input,
      async (target) => {
        const bytes = await readFile(target);
        return { bytes, image: decodePng(bytes), input: files.display(target) };
      },
    );
    const current = bytes.toString("base64");
    const previous = old.match(
      /data-current src="data:image\/png;base64,([\w+/=]+)"/,
    )?.[1];
    const last =
      previous === current
        ? old.match(
            /data-previous src="data:image\/png;base64,([\w+/=]+)"/,
          )?.[1]
        : previous;
    const [now, before, slot, tile, cube, comment, native] =
      p.lang === "zh-TW"
        ? [
            "目前版本",
            "上一版",
            "物品欄示意",
            "3 × 3 平鋪",
            "方塊示意",
            "想修改什麼？",
            "原始尺寸",
          ]
        : p.lang?.startsWith("zh")
          ? [
              "当前版本",
              "上一版",
              "物品栏示意",
              "3 × 3 平铺",
              "方块示意",
              "想修改什么？",
              "原始尺寸",
            ]
          : [
              "Current",
              "Previous",
              "Inventory preview",
              "3 × 3 Tiling",
              "Cube preview",
              "What would you change?",
              "Actual size",
            ];
    const frame = (caption: string, src: string, tag = "") =>
      `<figure><div><img ${tag} src="data:image/png;base64,${src}" alt="${caption}"></div><figcaption>${caption}</figcaption></figure>`;
    const faces = p.kind === "block" ? await files.faces(p) : undefined;
    const model =
      p.kind === "entity" && p.entity !== undefined
        ? await entityModel(files.workspace, p.entity, signal)
        : undefined;
    const caption =
      p.lang === "zh-TW"
        ? "模型預覽 · 預設姿勢"
        : p.lang === "zh-CN"
          ? "模型预览 · 默认姿势"
          : "Model preview · Default pose";
    const resolved = model?.status === "PASS" ? model : undefined;
    const figure = resolved
      ? `<figure><img data-model alt="${caption}" src="data:image/png;base64,${renderEntityModel(resolved.cubes, bytes).toString("base64")}"><figcaption>${caption}</figcaption></figure>`
      : "";
    const view = (v: "tile" | "cube" | "inventory") =>
      encodePng(artView(image, v, undefined, faces)).toString("base64");
    const html = `<!doctype html><html lang="${escape(p.lang ?? "en")}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(p.name)}</title><style>${css}</style></head>
<body><main class="mc-art"><header>ART CARD · ${image.width} × ${image.height} PX</header>
<h1>${escape(p.name)}</h1>${escape(p.note ?? "")}
${figure}
<section${p.kind === "entity" ? " data-skin" : ""}>${last ? frame(before, last, "data-previous") : ""}${frame(now, current, "data-current")}${p.kind === "item" ? frame(slot, view("inventory")) : p.kind === "block" ? frame(tile, view("tile")) + frame(cube, view("cube")) : ""}</section>
<small>${native} <img src="data:image/png;base64,${current}" alt="${native}"> · ${escape(input)}</small>
<p><label>${comment}<textarea name="feedback" rows="4"></textarea></label></p></main></body></html>`;
    if ((await existing(target)) !== old) throw Error("ART_CARD_CHANGED");
    await replaceArt(target, html);
    return {
      path: relative(files.workspace, target).replaceAll("\\", "/"),
      input,
      width: image.width,
      height: image.height,
      warning: model && model.status !== "PASS" ? model.message : undefined,
    };
  });
}
