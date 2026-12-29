import { readFileSync } from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";
import * as renderer from "../../vendor/minecraft-model/render.js";
import { safe } from "./runtime-files.ts";
import { chatLink, pageLink } from "./delivery-links.ts";
import { decodePng, encodePng } from "./png.ts";
import { previewUnit } from "./art-views.ts";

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
export type PreviewModel = {
  input: string;
  view?: string;
  name?: string;
  focus?: string;
};

// The model uses one sprite, even when the texture file contains a strip.
export function staticTexture(bytes: Buffer, metadata?: Buffer) {
  const { width, height, rgba } = decodePng(bytes);
  const a = metadata && JSON.parse(metadata.toString("utf8")).animation;
  const full = { w: width, h: height, p: rgba };
  if (!a) return full;
  const w = a.width ?? (a.height ? width : Math.min(width, height));
  const h = a.height ?? (a.width ? height : Math.min(width, height));
  const first = a.frames?.[0] ?? 0;
  const index = typeof first === "number" ? first : first.index;
  if (
    ![w, h, index].every(Number.isSafeInteger) ||
    w <= 0 ||
    h <= 0 ||
    width % w ||
    height % h ||
    index < 0 ||
    index >= (width / w) * (height / h)
  )
    return full;
  const x = (index * w) % width,
    y = Math.floor((index * w) / width) * h;
  const p = Buffer.alloc(w * h * 4);
  for (let row = 0; row < h; row++) {
    const offset = ((y + row) * width + x) * 4;
    rgba.copy(p, row * w * 4, offset, offset + w * 4);
  }
  return { w, h, p };
}

export function staticModelPixels(
  m: ReturnType<typeof renderer.resolve>,
  resource: (path: string) => Buffer | undefined,
  missing: Set<string>,
  view: renderer.ModelView = "four",
  focus?: Set<number>,
) {
  const textures: Record<string, { w: number; h: number; p: Buffer }> = {};
  for (const id of renderer.modelTextures(m)) {
    const [ns, path] = id.split(":");
    const file = "assets/" + ns + "/textures/" + path + ".png";
    const bytes = resource(file);
    if (!bytes) continue;
    textures[id] = staticTexture(bytes, resource(file + ".mcmeta"));
  }
  const geometry = renderer.scene(m, textures);
  for (const id of geometry.missing) missing.add(id);
  if (view === "four") {
    const side = 2 * previewUnit;
    const frame = focus ?? new Set(m.elements.map((_, i) => i));
    const rgba = Buffer.from(renderer.contact(geometry, side, frame));
    return { width: 2 * side, height: 2 * side, rgba };
  }
  const rgba = Buffer.from(renderer.renderView(geometry, view, focus));
  return { width: 768, height: 768, rgba };
}

export function renderStaticModel(
  ...args: Parameters<typeof staticModelPixels>
) {
  return encodePng(staticModelPixels(...args), {
    opaque: true,
    background: "#eff2e9",
  });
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
    const focus = p.focus?.trim();
    if (focus === "")
      throw Error(
        "MODEL_FOCUS: Supply a nonempty part name fragment or omit focus.",
      );
    const matches = new Set<number>();
    if (focus) {
      const part = focus.toLowerCase();
      m.elements.forEach(({ name }, index) => {
        if (typeof name === "string" && name.toLowerCase().includes(part))
          matches.add(index);
      });
      if (!matches.size) {
        const names = m.elements
          .map(({ name }) => name)
          .filter((name) => typeof name === "string" && name.trim())
          .slice(0, 8);
        throw Error(
          "MODEL_FOCUS: No matching parts for " +
            JSON.stringify(focus) +
            "." +
            (names.length ? " Parts: " + names.join(", ") + "." : "") +
            " Use a part name fragment or omit focus.",
        );
      }
    }
    const png = renderStaticModel(
      m,
      resource,
      missing,
      view as renderer.ModelView,
      focus ? matches : undefined,
    );
    const label =
      p.name?.trim() || basename(file, ".json").replaceAll("_", " ");
    const chat = chatLink(model, label);
    const page = pageLink("../" + local, label);
    const details = {
      model,
      view,
      elements: m.elements.length,
      ...(focus ? { focus, matches: matches.size } : {}),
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
        m.elements.length +
        (focus ? " focus=" + focus + " matches=" + matches.size : ""),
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
