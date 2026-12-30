// Read saves in a short-lived Node process. File writes belong to the bound project.
import { lstat, readdir } from "node:fs/promises";
import { join } from "node:path";
import {
  NbtFile,
  NbtString,
  NbtIntArray,
} from "../../vendor/structure/lodestone.mjs";
import { readArea, readLevel } from "./anvil.mjs";

const dimensions = { overworld: [], the_nether: ["DIM-1"], the_end: ["DIM1"] };
async function directory(base, ...parts) {
  let path = base;
  for (const part of parts) {
    path = join(path, part);
    try {
      if (!(await lstat(path)).isDirectory()) return false;
    } catch (error) {
      if (error.code === "ENOENT") return false;
      throw error;
    }
  }
  return path;
}

async function discover(roots, selected) {
  const worlds = [],
    issues = [];
  for (const [key, root] of Object.entries(roots)) {
    try {
      const saves = await directory(root, "saves");
      if (!saves) continue;
      for (const dir of await readdir(saves, { withFileTypes: true })) {
        if (!dir.isDirectory()) continue;
        const id = key + "/" + dir.name;
        if (selected && selected !== id) continue;
        const path = join(saves, dir.name);
        try {
          const info = await readLevel(join(path, "level.dat"));
          const available = [];
          for (const [name, sub] of Object.entries(dimensions)) {
            if (await directory(path, ...sub, "region")) available.push(name);
          }
          worlds.push({ id, ...info, dimensions: available });
        } catch (error) {
          if (error.code !== "ENOENT") issues.push(id + " / level.dat");
        }
      }
    } catch {
      issues.push(key + "/saves");
    }
  }
  return { worlds, issues };
}
async function main({ roots, world, dimension, action, from, to }) {
  const result = await discover(roots, world);
  if (action === "list" || !result.worlds.length) return result;
  const item = result.worlds[0];
  if (!item.dimensions.includes(dimension) || item.dataVersion !== 3955)
    return result;
  const [key, dir] = item.id.split("/");
  const path = join(
    roots[key],
    "saves",
    dir,
    ...dimensions[dimension],
    "region",
  );
  const { scene, entities, materials, blocks, blockEntities, chunks, missing } =
    await readArea(path, from, to);
  const data = {
    materials,
    blocks,
    blockEntities,
    chunks,
    missing,
    size: scene.getSize(),
    origin: from,
    world,
    dimension,
  };
  if (action !== "region" && !missing.length) {
    const root = scene.toNbt({ dataVersion: 3955 });
    root.set(
      "pi_site",
      new NbtString(JSON.stringify({ world, dimension, origin: from })),
    );
    root.set("pi_block_entities", new NbtIntArray(entities.flat()));
    data.base64 = Buffer.from(new NbtFile("", root, "gzip").write()).toString(
      "base64",
    );
  }
  return data;
}
console.log(JSON.stringify(await main(JSON.parse(process.argv[2]))));
