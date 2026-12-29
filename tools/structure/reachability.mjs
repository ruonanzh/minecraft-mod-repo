// Estimate movement in a structure, in foot coordinates. No world or collision engine.
const directions = [[1, 0, 'east', 'west'], [-1, 0, 'west', 'east'],
  [0, 1, 'south', 'north'], [0, -1, 'north', 'south']]
const clear = { free: true }, ladder = { free: true, climb: true }
const barrier = {}, solid = { height: 1 }, slab = { height: 0.5 }
const passable = /^(?:air|void_air|cave_air|short_grass|tall_grass|fern|large_fern|poppy|cornflower|oxeye_daisy|azure_bluet|dandelion|torch|wall_torch|redstone_wire)$|_(?:carpet|torch|button|pressure_plate|sapling)$/
const uncertain = /^(?:water|lava|powder_snow|scaffolding|vine|bubble_column|cobweb|fire|snow|pointed_dripstone)$|_(?:trapdoor|vines|bed)$/

function surface(state, openDoors, limits) {
  const { namespace, path: id } = state.getName()
  if (namespace !== 'minecraft' || uncertain.test(id)) {
    limits.add(state.getName().toString())
    return barrier
  }
  if (passable.test(id) || (id.endsWith('_sign') && !id.endsWith('_hanging_sign'))) return clear
  const props = state.getProperties()
  if (id === 'ladder') return { ladderFacing: props.facing ?? 'north' }
  if (id.endsWith('_door') || id.endsWith('_fence_gate')) {
    const canOpen = openDoors && id !== 'iron_door' && !id.includes('copper')
    return props.open === 'true' || canOpen ? clear : barrier
  }
  if (id === 'iron_bars' || /_(?:fence|wall|pane)$/.test(id)) return barrier
  if (id.endsWith('_slab') && (props.type ?? 'bottom') === 'bottom') return slab
  if (id.endsWith('_stairs') && props.half !== 'top') {
    return { height: 1, facing: props.facing ?? 'north' }
  }
  return solid
}

function checkPosition(size, p, label) {
  if (!Array.isArray(p) || p.length !== 3 ||
      size.some((n, i) => !Number.isInteger(p[i]) || p[i] < 0 || p[i] >= n)) {
    throw new RangeError('reachability: expected ' + label + ' as [x, y, z] inside ' + size.join('x'))
  }
}

export function reachability(structure, { start, targets, openDoors = false } = {}) {
  const size = structure.getSize()
  checkPosition(size, start, 'start')
  if (!Array.isArray(targets) || targets.length === 0) {
    throw new RangeError('reachability: supply at least one target foot position')
  }
  for (const p of targets) checkPosition(size, p, 'target')
  const [width, height, depth] = size
  const index = (x, y, z) => (y * depth + z) * width + x
  const limits = new Set()
  const cache = new Map()
  function raw(x, y, z) {
    if (x < 0 || x >= width || z < 0 || z >= depth || y < 0 || y >= height) return clear
    const state = structure.getBlock([x, y, z])?.state
    if (!state) return clear
    if (!cache.has(state)) cache.set(state, surface(state, openDoors, limits))
    return cache.get(state)
  }
  function at(x, y, z) {
    const cell = raw(x, y, z)
    if (!cell.ladderFacing) return cell
    const back = directions.find(d => d[3] === cell.ladderFacing)
    if (!back) return clear
    const support = raw(x + back[0], y, z + back[1])
    return support === solid || support.facing === cell.ladderFacing ? ladder : clear
  }
  function blocked(x, y, z) {
    const feet = at(x, y, z)
    if (!feet.free) return 'OCCUPIED'
    if (!at(x, y + 1, z).free) return 'INSUFFICIENT_HEADROOM'
    if (!feet.climb && !at(x, y - 1, z).height) return 'NO_SUPPORT'
  }

  // One flood fill for all targets. Only share faces in X/Z; try one step up or down.
  const queue = [], seen = new Set()
  function visit(p) {
    seen.add(index(...p))
    queue.push(p)
  }
  const startIssue = blocked(...start)
  if (!startIssue) visit(start)
  for (const [x, y, z] of queue) {
    const climbing = at(x, y, z).climb
    const floor = climbing ? solid : at(x, y - 1, z)
    if (climbing) {
      for (const h of [y + 1, y - 1]) {
        if (at(x, h, z).climb && !seen.has(index(x, h, z)) && !blocked(x, h, z)) visit([x, h, z])
      }
    }
    for (const [dx, dz, facing, reverse] of directions) {
      const u = x + dx, v = z + dz
      if (u < 0 || u >= width || v < 0 || v >= depth) continue
      for (const h of [y, y + 1, y - 1]) {
        if (h < 0 || h >= height || seen.has(index(u, h, v)) || blocked(u, h, v)) continue
        const nextFloor = at(u, h, v).climb ? solid : at(u, h - 1, v)
        const rise = h - y + nextFloor.height - floor.height
        if (Math.abs(rise) > 1) continue
        if (h > y && (!at(x, y + 2, z).free || nextFloor.facing && nextFloor.facing !== facing)) continue
        if (h < y && (!at(u, h + 2, v).free || floor.facing && floor.facing !== reverse)) continue
        visit([u, h, v])
      }
    }
  }

  function target(position) {
    if (startIssue) return { position, reachable: false, reason: 'START_' + startIssue }
    if (seen.has(index(...position))) return { position, reachable: true }
    let nearestReachable, distance = Infinity
    const [x, y, z] = position
    for (const p of queue) {
      const d = (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2
      if (d < distance) {
        distance = d
        nearestReachable = p
      }
    }
    return { position, reachable: false, nearestReachable, reason: blocked(x, y, z) ?? 'NO_ROUTE' }
  }
  const results = targets.map(target)
  return { reachableCount: queue.length, targets: results, limitations: [...limits] }
}
