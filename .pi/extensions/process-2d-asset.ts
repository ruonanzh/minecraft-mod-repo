import { readFile } from "node:fs/promises";
import { Type } from "typebox";
import type {
  ExtensionAPI,
  ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { artFiles, replaceArt } from "../lib/art.ts";
import { encodePng, type PngImage } from "../lib/png.ts";
import { agentArtView, previewUnit } from "../lib/art-views.ts";
import { comparison } from "../lib/asset-sheet.ts";
import { safe } from "../lib/runtime-files.ts";
import { transformArt, type RecolorOptions } from "../lib/art-recolor.ts";

const previewLimit = 12;
const color = Type.String({ pattern: "^#[0-9A-Fa-f]{6}$" });
const params = {
  source: Type.String({ description: "Source PNG in the bound mod." }),
  out: Type.String({
    description: "Separate output PNG. Replaces an existing output.",
  }),
  mode: Type.Optional(
    Type.Union([
      Type.Literal("map"),
      Type.Literal("hue"),
      Type.Literal("gradient"),
    ]),
  ),
  map: Type.Optional(
    Type.Record(Type.String(), color, {
      description: "Exact #RRGGBB to #RRGGBB replacements.",
    }),
  ),
  targetColor: Type.Optional(
    Type.String({
      description: "Hue from a non-gray #RRGGBB. Neutral pixels stay neutral.",
    }),
  ),
  gradient: Type.Optional(
    Type.Array(color, {
      minItems: 2,
      description: "Color stops from dark to light.",
    }),
  ),
  mask: Type.Optional(
    Type.String({
      description: "Same-size PNG. Nonzero alpha selects a pixel.",
    }),
  ),
  outline: Type.Optional(
    Type.Union([Type.Literal("adaptive"), Type.Literal("uniform")]),
  ),
  outlineStrength: Type.Optional(
    Type.Number({
      minimum: 0,
      maximum: 1,
      description:
        "Outline strength from 0 to 1. Default 0.5. Use 1 for full strength.",
    }),
  ),
};
type Job = RecolorOptions & {
  source: string;
  out: string;
  mask?: string;
};
async function processJobs(
  ctx: ExtensionContext,
  jobs: Job[],
  signal?: AbortSignal,
) {
  if (!jobs?.length || jobs.length > 200)
    throw Error("INVALID_BATCH: Supply 1 to 200 jobs.");
  const files = await artFiles(ctx);
  const sources = new Set<string>(),
    outputs = new Set<string>();
  const pending = [];
  const previews: PngImage[] = [];
  let total = 0;
  for (const [index, job] of jobs.entries()) {
    signal?.throwIfAborted();
    try {
      if (!job.source || !job.out)
        throw Error("Supply source and out PNG paths.");
      const source = await files.access("input", job.source, async (t) => t);
      const out = await files.access("out", job.out, async (t) => t);
      const mask =
        job.mask === undefined
          ? undefined
          : await files.access("mask", job.mask, async (t) => t);
      for (const path of [source, mask])
        if (path) sources.add(path.toLowerCase());
      const key = out.toLowerCase();
      if (outputs.has(key))
        throw Error("DUPLICATE_OUTPUT: Choose distinct output paths.");
      outputs.add(key);
      const input = await files.access("input", job.source, files.png);
      const selection = mask
        ? await files.access("mask", mask, files.png)
        : undefined;
      const { width, height } = input;
      total += width * height;
      if (total > 16777216)
        throw Error("Split the batch into smaller pixel totals.");
      const sidecar = files.path(source + ".mcmeta", ".mcmeta");
      const meta = safe(sidecar) ? await readFile(sidecar) : undefined;
      const metaOut = files.path(out + ".mcmeta", ".mcmeta");
      if (safe(metaOut) && (!meta || !meta.equals(await readFile(metaOut))))
        throw Error("METADATA_CONFLICT: Choose a fresh output name.");
      let fw = width,
        fh = height;
      if (meta && job.outline) {
        const a = JSON.parse(meta.toString("utf8")).animation;
        if (a) {
          fw = a.width ?? (a.height ? width : Math.min(width, height));
          fh = a.height ?? (a.width ? height : Math.min(width, height));
          if (
            ![fw, fh].every((v) => Number.isSafeInteger(v) && v > 0) ||
            width % fw ||
            height % fh
          )
            throw Error("Invalid animation frame size in .mcmeta.");
        }
      }
      const changed = transformArt(input, job, selection, fw, fh);
      if (previews.length < previewLimit) previews.push(input);
      const item = {
        source: files.display(source),
        out: files.display(out),
        width,
        height,
        changed,
        metadata: !!meta,
      };
      pending.push({ out, item, bytes: encodePng(input), meta, metaOut });
    } catch (e) {
      throw Error(
        "Job " + (index + 1) + " (" + job.source + "): " + (e as Error).message,
      );
    }
  }
  for (const target of outputs)
    if (sources.has(target))
      throw Error(
        "SOURCE_CONFLICT: Keep outputs separate from all source and mask paths.",
      );
  signal?.throwIfAborted();
  const first = previews[0];
  const image =
    jobs.length === 1 && Math.max(first.width, first.height) <= 2 * previewUnit
      ? {
          type: "image" as const,
          mimeType: "image/png" as const,
          data: encodePng(agentArtView(first, "zoom")).toString("base64"),
        }
      : comparison(previews.length, (i) => previews[i], "textures");
  for (const row of pending) {
    await replaceArt(row.out, row.bytes);
    if (row.meta) await replaceArt(row.metaOut, row.meta);
  }
  return { items: pending.map((r) => r.item), image };
}
export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "process_2d_asset",
    label: "Process Minecraft artwork",
    description:
      "Recolor PNGs with map, hue or gradient, optionally through a mask. Add an adaptive or uniform inner outline. Process one image or a batch.",
    promptSnippet: "Recolor or outline PNGs in the bound mod.",
    promptGuidelines: [
      "process_2d_asset accepts mod or workspace paths. Recolor takes source, out and mode. Batch takes jobs. Each job has its own settings. Outline defaults to adaptive at half strength. In Code Mode, use text(result.message) and image(result.image).",
    ],
    parameters: Type.Object({
      action: Type.Union([
        Type.Literal("recolor"),
        Type.Literal("outline"),
        Type.Literal("batch"),
      ]),
      ...params,
      source: Type.Optional(params.source),
      out: Type.Optional(params.out),
      jobs: Type.Optional(
        Type.Array(Type.Object(params), { minItems: 1, maxItems: 200 }),
      ),
    }),
    outputSchema: Type.Object({
      message: Type.String(),
      image: Type.Object({
        type: Type.Literal("image"),
        data: Type.String(),
        mimeType: Type.Literal("image/png"),
      }),
      items: Type.Array(
        Type.Object({
          source: Type.String(),
          out: Type.String(),
          width: Type.Integer(),
          height: Type.Integer(),
          changed: Type.Integer(),
          metadata: Type.Boolean(),
        }),
      ),
    }),
    async execute(_id, p, signal, _update, ctx) {
      const { action, jobs, ...job } = p;
      let list: Job[];
      if (action === "batch") {
        if (!jobs || Object.keys(job).length)
          throw Error(
            "INVALID_BATCH: Supply jobs instead of single-image settings.",
          );
        list = jobs;
      } else {
        if (jobs || !job.source || !job.out)
          throw Error("Supply source and out for a single PNG.");
        if (action === "recolor" && !job.mode)
          throw Error("INVALID_MODE: Choose map, hue or gradient.");
        if (action === "outline" && job.mode)
          throw Error("Choose recolor to combine mode and outline.");
        list = [
          {
            ...job,
            source: job.source,
            out: job.out,
            outline:
              action === "outline" ? (job.outline ?? "adaptive") : job.outline,
          },
        ];
      }
      const { items, image } = await processJobs(ctx, list, signal);
      const lines = items
        .slice(0, previewLimit)
        .map(({ out, width, height, changed }, i) => {
          const number = items.length > 1 ? `${i + 1}. ` : "";
          return `${number}${out} ${width}x${height} changed=${changed}`;
        });
      if (items.length > 1)
        lines.unshift(`Preview ${lines.length} of ${items.length}`);
      const message = "PASS: " + lines.join("\n");
      return {
        content: [{ type: "text" as const, text: message }, image],
        details: { items },
        structuredContent: { items, message, image },
      };
    },
  });
}
