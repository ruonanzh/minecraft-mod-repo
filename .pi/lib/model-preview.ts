import { readFileSync } from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";
import * as renderer from "../../vendor/minecraft-model/render.js";
import { safe } from "./runtime-files.ts";
import { decodePng, encodePng } from "./png.ts";

export const views = [
  "four",
  "perspective",
  "front",
  "back",
  "left",
  "right",
  "top",
  "bottom",
] as const;
export type PreviewModel = { input: string; view?: string; name?: string };

function links(model: string, local: string, name: string) {
  const markdown = name.replace(/[\\[\]]/g, "\\$&");
  const html = name
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  const url = (path: string) =>
    path
      .split("/")
      .map(encodeURIComponent)
      .join("/")
      .replaceAll("(", "%28")
      .replaceAll(")", "%29");
  return {
    chat: "[" + markdown + "](" + url(model) + ")",
    page: '<a href="../' + url(local) + '">' + html + "</a>",
  };
}

export function previewModel(workspace: string, mod: string, p: PreviewModel) {
  const input = p.input.replaceAll("\\", "/");
  const file = resolve(
    /^(?:\.\/)*your_mods\//i.test(input) ? workspace : mod,
    input,
  );
  const posix = (root: string) => relative(root, file).split(sep).join("/");
  const local = posix(mod),
    model = posix(workspace);
  if (!/^src\/main\/resources\/assets\/[^/]+\/models\/.+\.json$/i.test(local)) {
    throw Error(
      "MODEL_PATH: " +
        p.input +
        ". Use a JSON in " +
        relative(workspace, mod).split(sep).join("/") +
        "/src/main/resources/assets/<namespace>/models/.",
    );
  }
  const view = p.view ?? "four";
  if (!views.some((v) => v === view))
    throw Error("MODEL_VIEW: Choose " + views.join(", ") + ".");
  const root = join(mod, "src/main/resources");
  const missing = new Set<string>();
  function resource(path: string) {
    const target = resolve(root, path);
    if (!target.startsWith(join(root, "assets") + sep))
      throw Error("MODEL_PATH: Check resource " + path + ".");
    if (!safe(target)?.isFile()) return;
    return readFileSync(target);
  }
  try {
    if (!safe(file)?.isFile())
      throw Error("File not found. Check the model path.");
    const m = renderer.resolve(
      JSON.parse(readFileSync(file, "utf8")),
      (path) => {
        const bytes = resource(path);
        if (!bytes) {
          // 1.21.1 block/block only supplies GUI lighting and display transforms.
          if (path === "assets/minecraft/models/block/block.json") return;
          missing.add(path);
          return;
        }
        return JSON.parse(bytes.toString("utf8"));
      },
    );
    const textures: Record<string, { w: number; h: number; p: Buffer }> = {};
    for (const id of renderer.modelTextures(m)) {
      const [ns, path] = id.split(":");
      const bytes = resource("assets/" + ns + "/textures/" + path + ".png");
      if (!bytes) continue;
      const { width: w, height: h, rgba: p } = decodePng(bytes);
      textures[id] = { w, h, p };
    }
    const geometry = renderer.scene(m, textures);
    for (const id of geometry.missing) missing.add(id);
    const rgba = Buffer.from(
      renderer.renderView(geometry, view as renderer.ModelView),
    );
    const png = encodePng(
      { width: 768, height: 768, rgba },
      { opaque: true, background: "#eff2e9" },
    );
    const label =
      p.name?.trim() || basename(file, ".json").replaceAll("_", " ");
    const { chat, page } = links(model, local, label);
    const details = {
      model,
      view,
      elements: m.elements.length,
      missing: [...missing],
      chat,
      page,
    };
    const message = [
      (missing.size ? "PARTIAL" : "PASS") +
        ": " +
        model +
        " view=" +
        view +
        " elements=" +
        m.elements.length,
      "Chat: " + chat,
      "Final Mod Page: " + page,
      ...(missing.size
        ? [
            "Missing: " + [...missing].join(", "),
            "NEXT: Check parent models, texture references and local PNGs in this mod.",
          ]
        : []),
    ].join("\n");
    return { png, details, message };
  } catch (e) {
    throw Error(
      "MODEL_PREVIEW: " +
        model +
        " " +
        (e as Error).message +
        (missing.size ? " Missing: " + [...missing].join(", ") : ""),
    );
  }
}
