// Keep Lodestone and its module cache outside the long-lived Agent Host.
import { readFile } from "node:fs/promises";
import { NbtFile, Structure } from "../../vendor/structure/lodestone.mjs";
import { inspect, inspectPlacement } from "./inspect.mjs";
import { createOverlay } from "./overlay.mjs";
import { siteFraming } from "./framing.mjs";
import { selectPalette } from "./palette.mjs";

function siteInfo(root) {
  if (!root.hasString("pi_site")) return;
  const info = JSON.parse(root.getString("pi_site"));
  if (
    Array.isArray(info?.origin) &&
    info.origin.length === 3 &&
    info.origin.every(Number.isSafeInteger)
  )
    return info;
}

async function placement(building, bytes, options) {
  const { terrain, at, rotation, preview } = options;
  const data = await readFile(terrain);
  const { root } = NbtFile.read(data);
  const info = siteInfo(root);
  if (!info) return { error: "STRUCTURE_TERRAIN" };
  const positions = root.getIntArray("pi_block_entities").toSimplifiedJson();
  const entities = [];
  for (let i = 0; i < positions.length; i += 3)
    entities.push(positions.slice(i, i + 3));
  const ground = Structure.fromNbt(root);
  const framing =
    preview && (options.camera || options.view !== "overview")
      ? siteFraming(options)
      : undefined;
  const changes = preview ? [] : undefined;
  const { scene, stats } = createOverlay(
    ground,
    building,
    info.origin,
    entities,
  )(at, rotation, framing?.onBlock, changes);
  if (options.inspection) {
    return {
      ...inspectPlacement(scene, options.inspection, info.origin),
      size: scene.getSize(),
      origin: info.origin,
      outside: stats.outside,
    };
  }
  return {
    changes,
    framing: framing?.view(scene),
    base64: preview
      ? Buffer.from(scene.writeNbt({ dataVersion: 3955 })).toString("base64")
      : bytes.toString("base64"),
    stats,
    site: {
      origin: info.origin,
      world: info.world,
      dimension: info.dimension,
      at,
      rotation,
      terrain: preview ? undefined : data.toString("base64"),
    },
  };
}
try {
  const options = process.argv[3] && JSON.parse(process.argv[3]);
  const { root, bytes } = selectPalette(
    await readFile(process.argv[2]),
    options?.palette,
  );
  const structure = Structure.fromNbt(root);
  const result = options?.action
    ? inspect(structure, options)
    : options?.terrain
      ? await placement(structure, bytes, options)
      : { base64: bytes.toString("base64") };
  if (result.heightmap && !result.origin)
    result.heightmap.origin = siteInfo(root)?.origin;
  console.log(JSON.stringify({ size: structure.getSize(), ...result }));
} catch (e) {
  console.log(
    JSON.stringify({
      error:
        e.message === "STRUCTURE_PALETTE"
          ? e.message
          : e.code && !e.code.startsWith("Z_")
            ? "STRUCTURE_FILE"
            : "STRUCTURE_NBT",
      paletteCount: e.count,
    }),
  );
}
