import { reachability } from "./reachability.mjs";
import { terrainApi } from "./terrain.mjs";

const { heightmapFrom } = terrainApi({});

function surface(structure, from, to, ignore) {
  const map = heightmapFrom(structure, { from, to, ignore });
  const heights = [],
    blocks = [];
  let count = 0;
  for (let z = from[2]; z <= to[2]; z++) {
    const row = [],
      ids = [];
    for (let x = from[0]; x <= to[0]; x++) {
      const y = map.get(x, z);
      row.push(y);
      ids.push(
        y === null
          ? null
          : structure.getBlock([x, y, z]).state.getName().toString(),
      );
      if (y !== null) count++;
    }
    heights.push(row);
    blocks.push(ids);
  }
  // Project only the selected surface. The legend uses block IDs, not state variants.
  function* cells() {
    for (const [z, row] of blocks.entries()) {
      for (const [x, id] of row.entries()) {
        if (id !== null)
          yield { pos: [x + from[0], heights[z][x], z + from[2]], state: id };
      }
    }
  }
  const grid = sliceGrid(cells(), "y", from, to);
  return { count, heightmap: { from, to, heights, blocks }, grid };
}

// Y slices are maps with north at the top. Upright slices start at the highest Y.
function sliceGrid(blocks, axis, lo, hi) {
  const u = axis === "x" ? 2 : 0,
    v = axis === "y" ? 2 : 1;
  const w = hi[u] - lo[u] + 1,
    h = hi[v] - lo[v] + 1;
  // The caller keeps the full heightmap or the slice runs when the grid cannot fit.
  if (w > 200 || h > 200) return;
  const rows = Array.from({ length: h }, () => Array(w).fill("."));
  const codes = new Map();
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  for (const { pos, state } of blocks) {
    const key = state.toString();
    if (!codes.has(key)) {
      if (codes.size === alphabet.length) return;
      codes.set(key, alphabet[codes.size]);
    }
    rows[v === 1 ? hi[v] - pos[v] : pos[v] - lo[v]][pos[u] - lo[u]] =
      codes.get(key);
  }
  return {
    columns: "xyz"[u],
    firstColumn: lo[u],
    vertical: "xyz"[v],
    firstRow: v === 1 ? hi[v] : lo[v],
    rows: rows.map((row) => row.join("")),
    legend: Object.fromEntries([...codes].map(([id, letter]) => [letter, id])),
  };
}

// The overlay and the recipe APIs use local coordinates. Convert only at the boundary.
export function inspectPlacement(scene, options, origin) {
  const local = (p) => p.map((v, i) => v - origin[i]);
  const world = (p) => p.map((v, i) => v + origin[i]);
  const offset = (axis) => origin["xyz".indexOf(axis)];
  const query = { ...options, includeNbt: false };
  for (const key of ["pos", "from", "to", "start"])
    if (Array.isArray(query[key])) query[key] = local(query[key]);
  if (query.targets) query.targets = query.targets.map(local);
  if (query.action === "slice" && Number.isInteger(query.at))
    query.at -= offset(query.axis);

  const result = inspect(scene, query);
  const { runs, grid, heightmap, access } = result;
  for (const run of runs ?? []) {
    run.from = world(run.from);
    run.to = world(run.to);
  }
  if (grid) {
    grid.firstColumn += offset(grid.columns);
    grid.firstRow += offset(grid.vertical);
  }
  if (heightmap) {
    heightmap.from = world(heightmap.from);
    heightmap.to = world(heightmap.to);
    for (const row of heightmap.heights)
      for (let x = 0; x < row.length; x++)
        if (row[x] !== null) row[x] += origin[1];
  }
  for (const t of access?.targets ?? []) {
    t.position = world(t.position);
    if (t.nearestReachable) t.nearestReachable = world(t.nearestReachable);
  }
  return result;
}

// Lodestone's plain JSON rounds large long tags, including random loot seeds.
function tagData(tag) {
  if (tag.isCompound()) return tag.map((key, value) => [key, tagData(value)]);
  if (tag.isList() || tag.isLongArray()) return tag.map(tagData);
  if (tag.isLong() && !Number.isSafeInteger(tag.getAsNumber()))
    return tag.toBigInt().toString();
  return tag.toSimplifiedJson();
}

export function inspectEntities(records, { includeNbt, limit = 80 }) {
  let remainingBytes = 32 * 1024;
  const entities = records.slice(0, Math.min(limit, 200)).map(record => {
    const tag = record.getCompound("nbt");
    const entity = {
      id: tag.getString("id"),
      pos: record.getList("pos").toSimplifiedJson(),
      blockPos: record.getList("blockPos").toSimplifiedJson(),
      rotation: tag.has("Rotation") ? tag.getList("Rotation").toSimplifiedJson() : undefined,
    };
    if (includeNbt && remainingBytes >= 0) {
      const nbt = tagData(tag);
      remainingBytes -= Buffer.byteLength(JSON.stringify(nbt)) + 1;
      if (remainingBytes >= 0) entity.nbt = nbt;
    }
    return entity;
  });
  return { count: records.length, shown: entities.length, entities, nbtTruncated: remainingBytes < 0 };
}

// Return just the requested records. Do not send the entire structure to the host.
export function inspect(structure, options) {
  const { action, block, pos, axis, at } = options;
  if (action === "reachability") {
    try {
      const access = reachability(structure, options);
      return { count: access.targets.length, access };
    } catch (error) {
      if (
        error instanceof RangeError &&
        error.message.startsWith("reachability:")
      )
        return { issue: "REACHABILITY", reason: error.message };
      throw error;
    }
  }
  const size = structure.getSize();
  const lo = pos ?? options.from ?? [0, 0, 0];
  const hi = pos ?? options.to ?? size.map((n) => n - 1);
  if (action === "slice") {
    const i = ["x", "y", "z"].indexOf(axis);
    if (i < 0 || !Number.isInteger(at)) return { issue: "SLICE" };
    if (at < lo[i] || at > hi[i]) return { issue: "RANGE" };
    lo[i] = hi[i] = at;
  }
  if (
    lo.length !== 3 ||
    hi.length !== 3 ||
    size.some(
      (n, i) =>
        !Number.isInteger(lo[i]) ||
        !Number.isInteger(hi[i]) ||
        lo[i] < 0 ||
        hi[i] >= n ||
        lo[i] > hi[i],
    )
  )
    return { issue: "RANGE" };
  if (action === "heightmap") return surface(structure, lo, hi, options.ignore);
  const id = block && !block.includes(":") ? "minecraft:" + block : block;
  const blocks = structure
    .getBlocks()
    .filter(
      ({ pos, state }) =>
        (!id || state.getName().toString() === id) &&
        pos.every((v, i) => lo[i] <= v && v <= hi[i]),
    );
  const count = blocks.length;
  if (action === "summary") {
    const totals = new Map();
    let blockEntities = 0;
    for (const { state, nbt } of blocks) {
      const key = state.getName().toString();
      totals.set(key, (totals.get(key) ?? 0) + 1);
      if (nbt) blockEntities++;
    }
    const materials = Object.fromEntries(
      [...totals].sort((a, b) => b[1] - a[1]),
    );
    return { count, materials, blockEntities };
  }

  // Group adjacent identical states. A horizontal slice reads along X.
  const horizontal = action === "slice" && axis === "y";
  const along = horizontal ? 0 : 1;
  const across = 1 - along;
  blocks.sort(
    ({ pos: a }, { pos: b }) =>
      a[2] - b[2] || a[across] - b[across] || a[along] - b[along],
  );
  const runs = [];
  const limit = Math.min(options.limit ?? 80, 200);
  const blockEntityData = action === "query" && options.includeNbt ? [] : undefined;
  let remainingBytes = 32 * 1024;
  for (const { pos, state, nbt } of blocks) {
    const key = state.toString();
    const last = runs.at(-1);
    if (
      last &&
      last.state === key &&
      last.to[2] === pos[2] &&
      last.to[across] === pos[across] &&
      last.to[along] + 1 === pos[along]
    ) {
      last.to = pos;
    } else {
      if (runs.length >= limit) break;
      runs.push({ from: pos, to: pos, state: key });
    }
    // Identical states in one run can have different NBT at each position.
    if (blockEntityData && nbt && remainingBytes >= 0) {
      const entry = { pos, nbt: tagData(nbt) };
      remainingBytes -= Buffer.byteLength(JSON.stringify(entry)) + 1;
      if (remainingBytes >= 0) blockEntityData.push(entry);
    }
  }
  const shown = runs.reduce(
    (n, { from, to }) => n + to[along] - from[along] + 1,
    0,
  );
  const grid = action === "slice" ? sliceGrid(blocks, axis, lo, hi) : undefined;
  return { count, runs, shown, grid, blockEntityData, nbtTruncated: remainingBytes < 0 };
}
