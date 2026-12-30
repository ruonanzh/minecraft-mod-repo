import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { join } from "node:path";
import {
  NbtChunk,
  NbtFile,
  Structure,
} from "../../vendor/structure/lodestone.mjs";

async function openReadOnly(path) {
  const stat = await lstat(path);
  if (!stat.isFile()) throw Error("ANVIL_FILE");
  return open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
}

export async function readLevel(file) {
  const handle = await openReadOnly(file);
  try {
    const { root } = NbtFile.read(await handle.readFile());
    if (!root.hasCompound("Data")) throw Error("ANVIL_LEVEL");
    const data = root.getCompound("Data");
    const version = data.getCompound("Version");
    const player = data.getCompound("Player");
    const position = player.getList("Pos").toSimplifiedJson();
    const spawn = ["SpawnX", "SpawnY", "SpawnZ"];
    const result = {
      name: data.getString("LevelName"),
      version: version.getString("Name"),
      dataVersion: data.getNumber("DataVersion") || version.getNumber("Id"),
    };
    if (spawn.every((k) => data.hasNumber(k)))
      result.spawn = spawn.map((k) => data.getNumber(k));
    if (position.length === 3 && position.every(Number.isFinite))
      result.player = position.map(Math.floor);
    if (player.hasString("Dimension"))
      result.playerDimension = player.getString("Dimension");
    return result;
  } finally {
    await handle.close();
  }
}

async function bytesAt(file, position, length) {
  const bytes = Buffer.alloc(length);
  const result = await file.read(bytes, 0, length, position);
  if (result.bytesRead !== length) throw Error("ANVIL_TRUNCATED");
  return bytes;
}

// Anvil's location table stores a 3-byte sector offset and a 1-byte sector count.
// Read only the requested sectors, even for regions with hundreds of chunks.
async function chunkAt(file, table, x, z) {
  const index = 4 * ((x & 31) + 32 * (z & 31));
  const offset = table.readUIntBE(index, 3);
  const sectors = table[index + 3];
  if (!offset && !sectors) return "absent";
  if (offset < 2 || !sectors) return "invalid";
  const bytes = await bytesAt(file, offset * 4096, sectors * 4096);
  const length = bytes.readUInt32BE();
  const compression = bytes[4];
  if (length < 1 || 4 + length > bytes.length) return "invalid";
  if (compression < 1 || compression > 3) return "unsupported compression";
  const raw = bytes.subarray(5, 4 + length);
  const root = new NbtChunk(x & 31, z & 31, compression, 0, raw).getRoot();
  if (
    !root.hasNumber("xPos") ||
    !root.hasNumber("zPos") ||
    root.getNumber("xPos") !== x ||
    root.getNumber("zPos") !== z
  )
    return "invalid";
  const status = root.getString("Status");
  if (status !== "minecraft:full" && status !== "full")
    return status || "unknown status";
  if (
    !root
      .getList("sections")
      .getItems()
      .some((s) => s.hasCompound("block_states"))
  )
    return "invalid";
  return root;
}

const air = new Set([
  "minecraft:air",
  "minecraft:cave_air",
  "minecraft:void_air",
]);

function cropChunk(root, from, to) {
  const left = root.getNumber("xPos") * 16;
  const back = root.getNumber("zPos") * 16;
  const cells = [];
  for (const section of root.getList("sections").getItems()) {
    if (!section.hasNumber("Y")) throw Error("ANVIL_SECTION");
    const base = section.getNumber("Y") * 16;
    if (base > to[1] || base + 15 < from[1]) continue;
    // Light-only sections outside the dimension's terrain have no block states.
    if (!section.hasCompound("block_states")) continue;
    const states = section.getCompound("block_states");
    const palette = states.getList("palette").toSimplifiedJson();
    if (
      !palette.length ||
      palette.some(({ Name }) => !Name || typeof Name !== "string")
    )
      throw Error("ANVIL_PALETTE");
    if (palette.length === 1 && air.has(palette[0].Name)) continue;
    // Java 1.21.1 pads each long. No palette index spans two words.
    const bits = Math.max(4, Math.ceil(Math.log2(palette.length)));
    const slots = Math.floor(64 / bits);
    const mask = (1n << BigInt(bits)) - 1n;
    const words = states
      .getLongArray("data")
      .getItems()
      .map((w) => w.toBigInt());
    if (palette.length > 1 && words.length !== Math.ceil(4096 / slots))
      throw Error("ANVIL_WORDS");
    for (let y = Math.max(base, from[1]); y <= Math.min(base + 15, to[1]); y++)
      for (
        let z = Math.max(back, from[2]);
        z <= Math.min(back + 15, to[2]);
        z++
      )
        for (
          let x = Math.max(left, from[0]);
          x <= Math.min(left + 15, to[0]);
          x++
        ) {
          const pos = ((y & 15) << 8) | ((z & 15) << 4) | (x & 15);
          const index =
            palette.length === 1
              ? 0
              : Number(
                  (words[Math.floor(pos / slots)] >>
                    BigInt((pos % slots) * bits)) &
                    mask,
                );
          const state = palette[index];
          if (!state) throw Error("ANVIL_INDEX");
          if (!air.has(state.Name))
            cells.push([[x - from[0], y - from[1], z - from[2]], state]);
        }
  }
  return cells;
}

function* columns(x1, z1, x2, z2) {
  for (let z = z1; z <= z2; z++) for (let x = x1; x <= x2; x++) yield [x, z];
}

// Both corners are inclusive. Entity positions are relative to the crop.
// Do not export private player data, sign text, or container contents.
export async function readArea(regionDir, from, to) {
  const size = to.map((n, axis) => n - from[axis] + 1);
  const scene = new Structure(size);
  const missing = [],
    entities = [],
    materials = {};
  let chunks = 0,
    blocks = 0;
  const min = from.map((n) => Math.floor(n / 16));
  const max = to.map((n) => Math.floor(n / 16));

  for (const [rx, rz] of columns(
    Math.floor(min[0] / 32),
    Math.floor(min[2] / 32),
    Math.floor(max[0] / 32),
    Math.floor(max[2] / 32),
  )) {
    const path = join(regionDir, `r.${rx}.${rz}.mca`);
    let file, table, problem;
    try {
      file = await openReadOnly(path);
      table = await bytesAt(file, 0, 4096);
    } catch (error) {
      problem = error.code === "ENOENT" ? "absent" : "unreadable region";
    }
    try {
      for (const [x, z] of columns(
        Math.max(min[0], rx * 32),
        Math.max(min[2], rz * 32),
        Math.min(max[0], rx * 32 + 31),
        Math.min(max[2], rz * 32 + 31),
      )) {
        let root, cells;
        try {
          root = problem ?? (await chunkAt(file, table, x, z));
          if (typeof root === "string") {
            missing.push({ x, z, reason: root });
            continue;
          }
          cells = cropChunk(root, from, to);
        } catch {
          missing.push({ x, z, reason: "invalid" });
          continue;
        }
        for (const [pos, { Name, Properties }] of cells) {
          scene.addBlock(pos, Name, Properties ?? {});
          materials[Name] = (materials[Name] ?? 0) + 1;
        }
        for (const tag of root.getList("block_entities").getItems()) {
          if (!["x", "y", "z"].every((k) => tag.hasNumber(k))) continue;
          const pos = ["x", "y", "z"].map((k, i) => tag.getNumber(k) - from[i]);
          if (scene.isInside(pos)) entities.push(pos);
        }
        chunks++;
        blocks += cells.length;
      }
    } finally {
      await file?.close();
    }
  }

  return {
    scene,
    chunks,
    missing,
    blocks,
    blockEntities: entities.length,
    entities,
    materials,
    get bytes() {
      return scene.writeNbt({ compression: "gzip", dataVersion: 3955 });
    },
  };
}
