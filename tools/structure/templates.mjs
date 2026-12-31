// Read the client's templates in a short-lived process, like read.mjs.
import { openZip } from "../../.pi/lib/zip.ts";
import { NbtFile } from "../../vendor/structure/lodestone.mjs";
import { selectPalette } from "./palette.mjs";

const jar = openZip(process.argv[2]);
const prefix = "data/minecraft/structure/";
const poolDir = "data/minecraft/worldgen/template_pool/";
const markers = new Set([
  "air",
  "cave_air",
  "void_air",
  "structure_void",
  "structure_block",
  "jigsaw",
]);

function listTemplates() {
  const pools = new Map();
  for (const path of jar.names) {
    if (!path.startsWith(poolDir) || !path.endsWith(".json")) continue;
    const id = "minecraft:" + path.slice(poolDir.length, -5);
    function include(element) {
      if (typeof element.location === "string") {
        const key = element.location.replace(/^minecraft:/, "");
        if (!pools.has(key)) pools.set(key, new Set());
        pools.get(key).add(id);
      }
      element.elements?.forEach(include);
    }
    for (const { element } of JSON.parse(jar.read(path)).elements)
      include(element);
  }
  const parts = [];
  for (const path of jar.names) {
    if (!path.startsWith(prefix) || !path.endsWith(".nbt")) continue;
    const key = path.slice(prefix.length, -4);
    const { root } = NbtFile.read(jar.read(path));
    const palettes = root.getList("palettes");
    const states = palettes.length ? palettes.get(0) : root.getList("palette");
    const names = states.map((n) =>
      n.getString("Name").replace(/^minecraft:/, ""),
    );
    const solid = names.map((name) => !markers.has(name));
    let blocks = 0;
    root.getList("blocks").forEach((block) => {
      if (solid[block.getNumber("state")]) blocks++;
    });
    const visible = blocks > 0;
    const links = new Set();
    if (!visible && names.includes("jigsaw")) {
      root.getList("blocks").forEach((block) => {
        const pool = block.getCompound("nbt").getString("pool");
        if (pool && pool !== "minecraft:empty") links.add(pool);
      });
    }
    const entities = root.getList("entities");
    const ids = entities.map((e) => e.getCompound("nbt").getString("id"));
    parts.push({
      key,
      pools: [...(pools.get(key) ?? [])],
      links: [...links],
      size: root.getList("size").toSimplifiedJson(),
      blocks,
      entities: entities.length,
      entityIds: [...new Set(ids.filter(Boolean))],
      palettes: palettes.length || 1,
      visible,
      jigsaw: names.includes("jigsaw"),
    });
  }
  return parts;
}

const options = process.argv[3] && JSON.parse(process.argv[3]);
const result = options
  ? options.keys.map((key) =>
      selectPalette(
        jar.read(prefix + key + ".nbt"),
        options.palette,
      ).bytes.toString("base64"),
    )
  : listTemplates();
console.log(JSON.stringify(result));
