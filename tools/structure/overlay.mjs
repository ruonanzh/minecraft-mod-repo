// Shared by the browser card and the Node preview. Only the callers load Lodestone.
const sides = ["north", "east", "south", "west"];
const railOrder = ["north", "south", "east", "west"];
const air = new Set([
  "minecraft:air",
  "minecraft:cave_air",
  "minecraft:void_air",
]);

function turnState(state, turns) {
  if (!turns) return state;
  function turn(direction) {
    const index = sides.indexOf(direction);
    return index < 0 ? direction : sides[(index + turns) % 4];
  }
  const rotated = {};
  for (let [key, value] of Object.entries(state.getProperties())) {
    if (key === "facing") value = turn(value);
    if (key === "axis" && turns % 2 && (value === "x" || value === "z"))
      value = value === "x" ? "z" : "x";
    if (key === "rotation") value = String((Number(value) + turns * 4) % 16);
    if (key === "orientation" || key === "shape") {
      const parts = value.split("_").map(turn);
      // Rails name straight tracks north_south or east_west. Corners list Z before X.
      if (
        key === "shape" &&
        sides.includes(parts[0]) &&
        sides.includes(parts[1])
      ) {
        parts.sort((a, b) => railOrder.indexOf(a) - railOrder.indexOf(b));
      }
      value = parts.join("_");
    }
    rotated[turn(key)] = value;
  }
  return new state.constructor(state.getName(), rotated);
}

// 'at' is the minimum world corner of the rotated template, including empty margins.
export function createOverlay(terrain, building, origin, entities = []) {
  const occupied = new Set(entities.map(String));
  const [width, height, depth] = building.getSize();
  const blocks = building
    .getBlocks()
    .filter(({ state }) => !state.is("structure_void"));
  return function overlay(at, rotation = 0, onBlock, changes) {
    const [dx, dy, dz] = at.map((value, i) => value - origin[i]);
    const turns = rotation / 90;
    const stats = {
      placed: blocks.length,
      replaced: 0,
      filled: 0,
      cleared: 0,
      unchanged: 0,
      outside: 0,
      containers: 0,
      materials: {},
      size: turns % 2 ? [depth, height, width] : [width, height, depth],
    };
    const scene = terrain.clone();
    const palette = new Map();
    for (const {
      pos: [x, y, z],
      state,
      nbt,
    } of blocks) {
      let rx = x,
        rz = z;
      if (turns === 1) [rx, rz] = [depth - 1 - z, x];
      if (turns === 2) [rx, rz] = [width - 1 - x, depth - 1 - z];
      if (turns === 3) [rx, rz] = [z, width - 1 - x];
      const target = [rx + dx, y + dy, rz + dz];
      if (!terrain.isInside(target)) {
        stats.outside++;
        continue;
      }
      // Always compare against the original. The browser rebuilds its lookup after a write.
      const before = terrain.getBlock(target);
      if (before?.nbt || (occupied.size && occupied.has(String(target))))
        stats.containers++;
      if (!palette.has(state)) palette.set(state, turnState(state, turns));
      const next = palette.get(state);
      const id = before?.state.getName().toString();
      const wasAir = !id || air.has(id);
      const isAir = air.has(next.getName().toString());
      if (!isAir) onBlock?.(target, wasAir);
      const unchanged = (wasAir && isAir) || before?.state.equals(next);
      if (!unchanged) {
        changes?.push({
          pos: target.map((v, i) => v + origin[i]),
          before: before?.state.toString() ?? "minecraft:air",
          after: next.toString(),
        });
      }
      if (unchanged) {
        stats.unchanged++;
      } else if (wasAir) {
        stats.filled++;
      } else {
        if (isAir) stats.cleared++;
        stats.replaced++;
        stats.materials[id] = (stats.materials[id] ?? 0) + 1;
      }
      scene.addBlock(target, next.getName(), { ...next.getProperties() }, nbt);
    }
    return { scene, stats };
  };
}
