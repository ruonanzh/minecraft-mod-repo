import { isAir } from './composition.mjs'

function point(p, length, label) {
  if (!Array.isArray(p) || p.length !== length || !p.every(Number.isInteger)) {
    throw new Error(label + ': expected integer coordinates')
  }
  return p
}

function level(y) {
  if (y !== null && !Number.isInteger(y)) throw new Error('heightmap: expected an integer height or null')
  return y
}

// Average the occupied columns in a rectangle. Keep empty space out of the slope.
function mean(rows, x0, z0, x1, z1) {
  let sum = 0, count = 0
  for (let z = Math.max(0, z0); z <= Math.min(rows.length - 1, z1); z++) {
    for (let x = Math.max(0, x0); x <= Math.min(rows[z].length - 1, x1); x++) {
      const y = rows[z][x]
      if (y !== null) {
        sum += y
        count++
      }
    }
  }
  return count ? Math.round(sum / count) : null
}

export function terrainApi({ setBlock, place, bounds }) {
  function heightmap(size, sample = () => null) {
    const [width, depth] = point(size, 2, 'heightmap size')
    if (width <= 0 || depth <= 0) throw new Error('heightmap: expected positive width and depth')
    let rows = Array.from({ length: depth }, (_, z) =>
      Array.from({ length: width }, (_, x) => level(sample(x, z))))

    const map = {
      get(x, z) {
        return rows[z]?.[x] ?? null
      },
      set(x, z, y) {
        if (!Number.isInteger(x) || !Number.isInteger(z) || rows[z]?.[x] === undefined) {
          throw new Error('heightmap.set: expected a position inside the map')
        }
        rows[z][x] = level(y)
        return map
      },
      flatten({ from, to, height, falloff = 0 }) {
        const [x0, z0] = point(from, 2, 'flatten from')
        const [x1, z1] = point(to, 2, 'flatten to')
        if (!Number.isInteger(falloff) || falloff < 0 || x0 > x1 || z0 > z1) {
          throw new Error('flatten: expected ordered corners and a nonnegative integer falloff')
        }
        const target = height === undefined ? mean(rows, x0, z0, x1, z1) : level(height)
        if (target === null) return map
        for (let z = Math.max(0, z0 - falloff); z <= Math.min(depth - 1, z1 + falloff); z++) {
          for (let x = Math.max(0, x0 - falloff); x <= Math.min(width - 1, x1 + falloff); x++) {
            const y = rows[z][x]
            if (y === null) continue
            const d = Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, z0 - z, z - z1))
            if (d <= falloff) rows[z][x] = Math.round(target + (y - target) * d / (falloff + 1))
          }
        }
        return map
      },
      smooth({ radius = 1, iterations = 1 } = {}) {
        if (![radius, iterations].every(n => Number.isInteger(n) && n >= 0)) {
          throw new Error('smooth: expected nonnegative integer radius and iterations')
        }
        for (let i = 0; i < iterations; i++) {
          rows = rows.map((row, z) => row.map((y, x) => y === null ? null :
            mean(rows, x - radius, z - radius, x + radius, z + radius)))
        }
        return map
      },
      fill(scene, block, { fromY = 0 } = {}) {
        if (!Number.isInteger(fromY)) throw new Error('heightmap.fill: expected an integer fromY')
        for (let z = 0; z < depth; z++) {
          for (let x = 0; x < width; x++) {
            const top = rows[z][x]
            if (top === null) continue
            for (let y = fromY; y <= top; y++) {
              const material = typeof block === 'function' ? block(x, y, z, top) : block
              if (material != null) setBlock(scene, [x, y, z], material)
            }
          }
        }
        return scene
      },
    }
    return map
  }

  function heightmapFrom(structure, { from = [0, 0, 0], to, ignore = [] } = {}) {
    const size = structure.getSize()
    const [x0, y0, z0] = point(from, 3, 'heightmapFrom from')
    const [x1, y1, z1] = point(to ?? size.map(n => n - 1), 3, 'heightmapFrom to')
    const skipped = new Set(ignore.map(id => id.includes(':') ? id : 'minecraft:' + id))
    const map = heightmap([size[0], size[2]])
    for (const { pos: [x, y, z], state } of structure.getBlocks()) {
      if (x < x0 || y < y0 || z < z0 || x > x1 || y > y1 || z > z1) continue
      if (isAir(state) || skipped.has(state.getName().toString())) continue
      if (y > (map.get(x, z) ?? -1)) map.set(x, z, y)
    }
    return map
  }

  function projectStart(map, size, { at, origin = [0, 0, 0], rotation = 0, startHeight = 0 } = {}) {
    const [x, z] = point(at, 2, 'projectStart at')
    const [ox, oy, oz] = point(origin, 3, 'projectStart origin')
    point(size, 3, 'projectStart size')
    if (size.some(n => n <= 0)) throw new Error('projectStart: expected positive size')
    if (![0, 90, 180, 270].includes(rotation)) throw new Error('projectStart: expected rotation 0, 90, 180 or 270')
    if (!Number.isInteger(startHeight)) throw new Error('projectStart: expected integer startHeight')
    const [width, depth] = rotation % 180 ? [size[2], size[0]] : [size[0], size[2]]
    // JigsawPlacement divides the inclusive world bounds by two before converting to local indices.
    const cx = Math.trunc((2 * x + width - 1) / 2)
    const cz = Math.trunc((2 * z + depth - 1) / 2)
    const top = map.get(cx - ox, cz - oz)
    if (top === null) throw new Error('projectStart: missing center height at [' + cx + ', ' + cz + ']')
    // For a rigid single_pool_element, the first free Y (+1) and ground level delta (-1) cancel.
    return [x, oy + top + startHeight, z]
  }

  function placeOnTerrain(scene, part, terrain, { at, height, foundation, footprint }) {
    const [x0, z0] = point(at, 2, 'placeOnTerrain at')
    const box = bounds(part)
    if (!box) throw new Error('placeOnTerrain: expected a part with non-air blocks')
    // Sample actual columns, not the bounding rectangle of an arch or an L-shaped plan.
    const columns = new Map()
    function include(dx, dz) {
      const x = x0 + dx, z = z0 + dz
      const ground = terrain.get(x, z)
      if (ground !== null) columns.set(x + ',' + z, [x, ground, z])
    }
    if (footprint) {
      for (const cell of footprint) include(...point(cell, 2, 'placeOnTerrain footprint'))
    } else {
      for (const { pos: [x, , z], state } of part.getBlocks()) if (!isAir(state)) include(x, z)
    }
    let groundY = height
    if (groundY === undefined) {
      if (!columns.size) throw new Error('placeOnTerrain: no ground under footprint, supply height')
      groundY = -Infinity
      for (const [, y] of columns.values()) groundY = Math.max(groundY, y)
    }
    if (!Number.isInteger(groundY)) throw new Error('placeOnTerrain: expected an integer height')
    const y0 = groundY + 1 - box.min[1]
    const placement = place(scene, part, [x0, y0, z0])
    if (foundation != null) {
      for (const [x, ground, z] of columns.values()) {
        for (let y = ground + 1; y <= groundY; y++) {
          // Preserve any air cutouts below the lowest solid layer.
          if (y >= y0 && part.getBlock([x - x0, y - y0, z - z0])) continue
          setBlock(scene, [x, y, z], foundation)
        }
      }
    }
    return placement
  }

  return { heightmap, heightmapFrom, projectStart, placeOnTerrain }
}
