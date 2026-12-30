// Red-and-white striped lighthouse island
// A vanilla structure build recipe for minecraft-builder-skill (Lodestone).
// Coordinates: x = east, y = up, z = south.

const SX = 73
const SY = 64
const SZ = 73
const SEA = 6

const ISLE_X = 36
const ISLE_Z = 36

const LH_X = 29
const LH_Z = 36

const COT = { x0: 48, x1: 59, z0: 32, z1: 42, xc: 53.5, zc: 37 }

const TREE_DEFS = [
  { x: 17, z: 44, seed: 11 },
  { x: 20, z: 22, seed: 23 },
  { x: 55, z: 54, seed: 37 },
]

const BOULDER_DEFS = [
  { x: 18, z: 50, r: 2.0, h: 2.0, seed: 101 },
  { x: 15, z: 34, r: 1.7, h: 1.7, seed: 102 },
  { x: 59, z: 49, r: 1.8, h: 2.0, seed: 103 },
  { x: 23, z: 26, r: 1.5, h: 1.5, seed: 104 },
  { x: 34, z: 59, r: 1.8, h: 1.6, seed: 105 },
]

const REEF_DEFS = [
  { x: 55, z: 57, r: 3.1, peak: 9, seed: 501 },
  { x: 67, z: 45, r: 2.7, peak: 8, seed: 502 },
  { x: 55, z: 15, r: 3.0, peak: 9, seed: 503 },
  { x: 15, z: 15, r: 3.0, peak: 8, seed: 504 },
  { x: 9, z: 54, r: 2.5, peak: 7, seed: 505 },
  { x: 36, z: 67, r: 3.1, peak: 8, seed: 506 },
  { x: 64, z: 62, r: 2.1, peak: 7, seed: 507 },
]

const WAVE_ARCS = [
  { x: 10.5, z: 10.5, r: 4.2, a0: 0.35, a1: 1.55, seed: 401 },
  { x: 63.5, z: 62.5, r: 4.6, a0: 3.25, a1: 4.55, seed: 402 },
  { x: 64.0, z: 9.5, r: 3.8, a0: 1.75, a1: 2.95, seed: 403 },
  { x: 8.0, z: 61.0, r: 4.0, a0: -0.75, a1: 0.45, seed: 404 },
  { x: 36.5, z: 69.0, r: 3.8, a0: 3.75, a1: 4.90, seed: 405 },
  { x: 69.5, z: 37.0, r: 3.2, a0: 2.55, a1: 3.75, seed: 406 },
  { x: 36.5, z: 4.0, r: 3.4, a0: 0.55, a1: 1.75, seed: 407 },
  { x: 49.0, z: 68.5, r: 2.8, a0: 3.60, a1: 4.70, seed: 408 },
]

function hashInt(x, z, seed = 0) {
  let h = (Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1274126177)) >>> 0
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
  h = (h ^ (h >>> 16)) >>> 0
  return h / 4294967296
}

function hash3(x, y, z, seed = 0) {
  let h = (Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 2246822519) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 3266489917)) >>> 0
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0
  h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function noise2(x, z, seed = 0) {
  const xi = Math.floor(x)
  const zi = Math.floor(z)
  const xf = x - xi
  const zf = z - zi
  const u = xf * xf * (3 - 2 * xf)
  const v = zf * zf * (3 - 2 * zf)
  const a = hashInt(xi, zi, seed)
  const b = hashInt(xi + 1, zi, seed)
  const c = hashInt(xi, zi + 1, seed)
  const d = hashInt(xi + 1, zi + 1, seed)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

function fbm(x, z, seed = 0) {
  return 0.55 * noise2(x, z, seed) + 0.30 * noise2(x * 2.03 + 3.1, z * 2.03 - 1.7, seed + 11) + 0.15 * noise2(x * 4.1 - 2.0, z * 4.1 + 5.0, seed + 23)
}

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v))
}

export default function build(api) {
  const structure = api.createStructure([SX, SY, SZ])

  // A dense mirror of what we have placed so later stages can query it.
  const grid = new Array(SX * SY * SZ).fill(null)
  const gidx = (x, y, z) => (y * SZ + z) * SX + x
  const inBounds = (x, y, z) => x >= 0 && x < SX && y >= 0 && y < SY && z >= 0 && z < SZ
  const get = (x, y, z) => (inBounds(x, y, z) ? grid[gidx(x, y, z)] : null)
  const has = (x, y, z) => get(x, y, z) !== null
  const set = (x, y, z, block) => {
    if (!inBounds(x, y, z)) return
    grid[gidx(x, y, z)] = block
    api.setBlock(structure, [x, y, z], block)
  }
  const clear = (x, y, z) => set(x, y, z, 'minecraft:air')
  const baseId = block => (block == null ? null : block.split('[')[0])
  const cellIdx = (x, z) => z * SX + x

  // ---------------------------------------------------------------------------
  // 0. Shape helpers
  // ---------------------------------------------------------------------------

  function islandQ(x, z) {
    const dx = (x - ISLE_X) / 27.5
    const dz = (z - ISLE_Z) / 21.5
    const theta = Math.atan2(dz, dx)
    const wobble =
      1 +
      0.07 * Math.sin(3 * theta + 0.6) +
      0.04 * Math.sin(5 * theta + 2.0) +
      0.025 * Math.cos(7 * theta + 0.4)
    const n = (fbm(x * 0.13 + 7.1, z * 0.13 - 3.4, 7) - 0.5) * 0.09
    return Math.sqrt(dx * dx + dz * dz) / wobble + n
  }

  function terrainHeightAt(x, z) {
    const q = islandQ(x, z)
    if (q >= 1) return null
    const land = 1 - q
    let h = 6 + Math.round(3.5 * smoothstep(0.015, 0.36, land))

    const k1 = Math.exp(-(((x - 18) / 5.5) ** 2 + ((z - 44) / 5.0) ** 2)) * 2.0
    const k2 = Math.exp(-(((x - 20) / 5.2) ** 2 + ((z - 22) / 4.8) ** 2)) * 1.7
    const k3 = Math.exp(-(((x - 55) / 5.0) ** 2 + ((z - 54) / 5.2) ** 2)) * 1.6
    h += Math.round(k1 + k2 + k3)

    const dLH = Math.hypot(x - LH_X, z - LH_Z)
    const functional = dLH <= 11.8 || (x >= 34 && x <= 63.5 && z >= 28 && z <= 46)
    if (functional) h = 9
    return clamp(h, 7, 12)
  }

  function oceanFloorAt(x, z, q) {
    const n = noise2(x * 0.21 + 1.3, z * 0.21 - 4.2, 31)
    return clamp(5 - Math.floor((q - 1) * 22 + (n - 0.5) * 2.2), 1, 5)
  }

  function inBuildReserve(x, z) {
    const dLH = Math.hypot(x - LH_X, z - LH_Z)
    if (dLH <= 12.5) return true
    if (x >= 34 && x <= 63.8 && z >= 28 && z <= 46.2) return true
    if (x >= 36 && x <= 48 && z >= 30 && z <= 43) return true
    for (const t of TREE_DEFS) {
      if (Math.hypot(x - t.x, z - t.z) <= 3.3) return true
    }
    for (const b of BOULDER_DEFS) {
      if (Math.hypot(x - b.x, z - b.z) <= b.r + 1.6) return true
    }
    return false
  }

  const landTop = new Int16Array(SX * SZ).fill(-1)
  const seabed = new Int16Array(SX * SZ).fill(-1)
  const topMat = new Array(SX * SZ).fill(null)

  const pickStone = (x, y, z, seed = 0) => {
    const r = hash3(x, y, z, seed)
    if (r < 0.74) return 'minecraft:stone'
    if (r < 0.86) return 'minecraft:andesite'
    if (r < 0.93) return 'minecraft:diorite'
    if (r < 0.98) return 'minecraft:granite'
    return 'minecraft:gravel'
  }

  const GRASS = 'minecraft:grass_block[snowy=false]'

  // ---------------------------------------------------------------------------
  // 1. Terrain, beaches, seabed and ocean
  // ---------------------------------------------------------------------------

  for (let x = 0; x < SX; x += 1) {
    for (let z = 0; z < SZ; z += 1) {
      const q = islandQ(x, z)
      const h = terrainHeightAt(x, z)
      const idx = cellIdx(x, z)

      if (h != null) {
        landTop[idx] = h
        const r = hash3(x, 0, z, 61)
        let top
        const functional = Math.hypot(x - LH_X, z - LH_Z) <= 12.8 || (x >= 33 && x <= 64.5 && z >= 27 && z <= 47)
        if (functional) {
          top = GRASS
        } else if (h <= 7) {
          if (r < 0.34) top = 'minecraft:sand'
          else if (r < 0.55) top = 'minecraft:gravel'
          else if (r < 0.72) top = 'minecraft:stone'
          else if (r < 0.86) top = 'minecraft:mossy_cobblestone'
          else top = GRASS
        } else if (h === 8) {
          const n = fbm(x * 0.17 + 2.3, z * 0.17 - 7.1, 41)
          if (n > 0.60 && r < 0.55) top = r < 0.3 ? 'minecraft:stone' : 'minecraft:mossy_cobblestone'
          else if (r < 0.13) top = 'minecraft:gravel'
          else top = GRASS
        } else {
          const rock = fbm(x * 0.11 + 13.7, z * 0.11 + 2.4, 55)
          if (rock > 0.66) top = r < 0.55 ? 'minecraft:stone' : 'minecraft:mossy_cobblestone'
          else top = GRASS
        }
        topMat[idx] = top

        const stonyTop = !top.startsWith('minecraft:grass')
        for (let y = 0; y <= h; y += 1) {
          let b
          if (y === h) b = top
          else if (y >= h - 2) {
            if (stonyTop) {
              if (top.startsWith('minecraft:sand')) b = y === h - 1 ? 'minecraft:sand' : 'minecraft:sandstone'
              else if (top.startsWith('minecraft:gravel')) b = 'minecraft:gravel'
              else b = pickStone(x, y, z, 65)
            } else {
              b = hash3(x, y, z, 63) < 0.16 ? 'minecraft:coarse_dirt' : 'minecraft:dirt'
            }
          } else {
            b = pickStone(x, y, z, 67)
          }
          set(x, y, z, b)
        }
      } else {
        const sd = oceanFloorAt(x, z, q)
        seabed[idx] = sd
        const r = hash3(x, 0, z, 71)
        let floorTop
        if (sd >= 4) {
          floorTop = r < 0.58 ? 'minecraft:sand' : r < 0.82 ? 'minecraft:gravel' : r < 0.92 ? 'minecraft:stone' : 'minecraft:clay'
        } else if (sd >= 2) {
          floorTop = r < 0.36 ? 'minecraft:sand' : r < 0.68 ? 'minecraft:gravel' : r < 0.86 ? 'minecraft:stone' : 'minecraft:clay'
        } else {
          floorTop = r < 0.22 ? 'minecraft:sand' : r < 0.5 ? 'minecraft:gravel' : r < 0.85 ? 'minecraft:stone' : 'minecraft:clay'
        }
        for (let y = 0; y <= sd; y += 1) {
          const b = y === sd ? floorTop : pickStone(x, y, z, 73)
          set(x, y, z, b)
        }
        for (let y = sd + 1; y <= SEA; y += 1) {
          set(x, y, z, 'minecraft:water[level=0]')
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Land rocks and trees (before the buildings and the path)
  // ---------------------------------------------------------------------------

  function buildBoulder(def) {
    const R = Math.ceil(def.r + 1.2)
    for (let dx = -R; dx <= R; dx += 1) {
      for (let dz = -R; dz <= R; dz += 1) {
        const x = def.x + dx
        const z = def.z + dz
        if (x < 0 || x >= SX || z < 0 || z >= SZ) continue
        const gy = landTop[cellIdx(x, z)]
        if (gy < 0) continue
        const wobble = (noise2(x * 0.6 + 4.2, z * 0.6 - 2.1, def.seed) - 0.5) * 0.8
        const d = Math.hypot(dx, dz) + wobble
        if (d > def.r) continue
        const hgt = Math.max(1, Math.round(0.55 + (def.h * (1 - d / def.r)) * (0.72 + 0.42 * hashInt(x, z, def.seed + 3))))
        for (let k = 0; k < hgt; k += 1) {
          const r = hash3(x, gy + k, z, def.seed + 7)
          let b
          if (r < 0.34) b = 'minecraft:stone'
          else if (r < 0.55) b = 'minecraft:andesite'
          else if (r < 0.78) b = 'minecraft:mossy_cobblestone'
          else if (r < 0.92) b = 'minecraft:cobblestone'
          else b = 'minecraft:tuff'
          set(x, gy + 1 + k, z, b)
        }
      }
    }
  }

  for (const b of BOULDER_DEFS) buildBoulder(b)

  function buildSpruce(def) {
    const gy = landTop[cellIdx(def.x, def.z)]
    if (gy < 0) return
    // The highest of the tree's footprint anchors the trunk.
    let base = gy
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        const g = landTop[cellIdx(def.x + dx, def.z + dz)]
        if (g > base) base = g
      }
    }
    const height = 6 + (def.seed % 2)
    const top = base + height
    for (let y = base + 1; y <= top; y += 1) {
      set(def.x, y, def.z, 'minecraft:spruce_log[axis=y]')
    }
    const tiers = [
      { dy: -4, radius: 2.25 },
      { dy: -3, radius: 1.85 },
      { dy: -2, radius: 1.5 },
      { dy: -1, radius: 1.05 },
      { dy: 0, radius: 0.65 },
    ]
    for (const tier of tiers) {
      const yy = top + tier.dy
      const R = Math.ceil(tier.radius)
      for (let dx = -R; dx <= R; dx += 1) {
        for (let dz = -R; dz <= R; dz += 1) {
          if (dx === 0 && dz === 0) continue
          if (Math.hypot(dx, dz) > tier.radius + 0.15) continue
          if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue
          const x = def.x + dx
          const z = def.z + dz
          if (has(x, yy, z)) continue
          set(x, yy, z, 'minecraft:spruce_leaves')
        }
      }
    }
    const tipY = top + 1
    if (!has(def.x, tipY, def.z)) set(def.x, tipY, def.z, 'minecraft:spruce_leaves')
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!has(def.x + dx, top + 1, def.z + dz)) set(def.x + dx, top + 1, def.z + dz, 'minecraft:spruce_leaves')
    }
  }

  for (const t of TREE_DEFS) buildSpruce(t)

  // ---------------------------------------------------------------------------
  // 3. Grass, wild flowers, path and its lamp post
  // ---------------------------------------------------------------------------

  const SINGLE_FLOWERS = ['minecraft:poppy', 'minecraft:dandelion', 'minecraft:azure_bluet', 'minecraft:oxeye_daisy', 'minecraft:cornflower', 'minecraft:white_tulip', 'minecraft:allium']

  for (let x = 1; x < SX - 1; x += 1) {
    for (let z = 1; z < SZ - 1; z += 1) {
      const idx = cellIdx(x, z)
      const gy = landTop[idx]
      if (gy < 1) continue
      if (topMat[idx] !== GRASS) continue
      if (inBuildReserve(x, z)) continue
      if (islandQ(x, z) > 0.955) continue
      const y = gy + 1
      if (has(x, y, z)) continue
      const r = hash3(x, y, z, 801)
      const meadow = fbm(x * 0.16 + 3.2, z * 0.16 - 8.6, 77)

      if (r < 0.030 && meadow > 0.44) {
        const speciesField = noise2(x * 0.22 + 15.2, z * 0.22 - 4.4, 79)
        const species = SINGLE_FLOWERS[Math.floor(speciesField * SINGLE_FLOWERS.length) % SINGLE_FLOWERS.length]
        set(x, y, z, species)
      } else if (r < 0.066 && meadow > 0.47 && !has(x, y + 1, z)) {
        set(x, y, z, 'minecraft:tall_grass[half=lower]')
        set(x, y + 1, z, 'minecraft:tall_grass[half=upper]')
      } else if (r < 0.21) {
        set(x, y, z, 'minecraft:short_grass')
      }
    }
  }

  // A winding stone path from the lighthouse steps to the keeper's porch.
  const pathPts = []
  for (let i = 0; i <= 160; i += 1) {
    const t = i / 160
    const u = 1 - t
    const x = u ** 3 * 38.2 + 3 * u * u * t * 40.6 + 3 * u * t * t * 44.2 + t ** 3 * 46.7
    const z = u ** 3 * 36.0 + 3 * u * u * t * 34.8 + 3 * u * t * t * 38.8 + t ** 3 * 37.0
    pathPts.push([x, z])
  }

  function pathDist(x, z) {
    let best = Infinity
    for (const [px, pz] of pathPts) {
      const d = (px - x) * (px - x) + (pz - z) * (pz - z)
      if (d < best) best = d
    }
    return Math.sqrt(best)
  }

  for (let x = 38; x <= 46; x += 1) {
    for (let z = 31; z <= 43; z += 1) {
      if (x === 38 && z === 36) continue
      const gy = landTop[cellIdx(x, z)]
      if (gy !== 9) continue
      const d = pathDist(x, z)
      const wobble = (noise2(x * 0.72 + 2.0, z * 0.72 - 5.0, 91) - 0.5) * 0.55
      const width = 1.52 + wobble
      if (d > width) continue
      const r = hash3(x, 9, z, 93)
      let b
      if (d > width - 0.5) {
        if (r < 0.42) b = 'minecraft:stone_bricks'
        else if (r < 0.68) b = 'minecraft:mossy_stone_bricks'
        else if (r < 0.84) b = 'minecraft:andesite'
        else b = 'minecraft:polished_andesite'
      } else {
        if (r < 0.28) b = 'minecraft:cobblestone'
        else if (r < 0.48) b = 'minecraft:mossy_cobblestone'
        else if (r < 0.64) b = 'minecraft:stone_bricks'
        else if (r < 0.80) b = 'minecraft:andesite'
        else if (r < 0.92) b = 'minecraft:gravel'
        else b = 'minecraft:mossy_stone_bricks'
      }
      set(x, 9, z, b)
    }
  }

  // Lighthouse approach step.
  set(38, 9, 36, 'minecraft:stone_brick_stairs[facing=west,half=bottom,shape=straight,waterlogged=false]')
  clear(38, 10, 36)

  // Stone path lamp post.
  for (let y = 10; y <= 12; y += 1) set(42, y, 40, 'minecraft:dark_oak_fence')
  set(42, 13, 40, 'minecraft:lantern[hanging=false,waterlogged=false]')

  // ---------------------------------------------------------------------------
  // 4. The lighthouse
  // ---------------------------------------------------------------------------

  // Circular stone plinth, two courses high.
  for (let y = 9; y <= 10; y += 1) {
    for (let dx = -10; dx <= 10; dx += 1) {
      for (let dz = -10; dz <= 10; dz += 1) {
        const d = Math.hypot(dx, dz)
        if (d > 8.7) continue
        const r = hash3(LH_X + dx, y, LH_Z + dz, 1100 + y)
        let b
        if (y === 9) {
          if (d > 7.6) b = r < 0.5 ? 'minecraft:stone_bricks' : r < 0.8 ? 'minecraft:mossy_stone_bricks' : 'minecraft:cobblestone'
          else b = r < 0.5 ? 'minecraft:stone_bricks' : r < 0.78 ? 'minecraft:andesite' : 'minecraft:polished_andesite'
        } else {
          if (d > 8.05) b = r < 0.6 ? 'minecraft:stone_bricks' : 'minecraft:mossy_stone_bricks'
          else if (d > 7.1) b = r < 0.5 ? 'minecraft:stone_bricks' : r < 0.8 ? 'minecraft:polished_andesite' : 'minecraft:chiseled_stone_bricks'
          else b = r < 0.65 ? 'minecraft:polished_andesite' : 'minecraft:stone_bricks'
        }
        set(LH_X + dx, y, LH_Z + dz, b)
      }
    }
  }

  // Tapered striped tower wall.
  const towerWall = new Map()
  const key2 = (dx, dz) => `${dx},${dz}`
  const towerRadius = y => 6.5 - (2.5 * (y - 11)) / 30

  for (let y = 11; y <= 41; y += 1) {
    const R = towerRadius(y)
    const band = y <= 17 ? 'red' : y <= 24 ? 'white' : y <= 31 ? 'red' : y <= 38 ? 'white' : 'red'
    const row = new Set()
    for (let dx = -8; dx <= 8; dx += 1) {
      for (let dz = -8; dz <= 8; dz += 1) {
        const d = Math.hypot(dx, dz)
        if (d > R + 0.22 || d <= R - 0.8) continue
        const r = hash3(LH_X + dx, y, LH_Z + dz, 1200)
        let b
        if (band === 'red') b = r < 0.16 ? 'minecraft:red_terracotta' : 'minecraft:red_concrete'
        else b = r < 0.20 ? 'minecraft:smooth_quartz' : 'minecraft:white_concrete'
        set(LH_X + dx, y, LH_Z + dz, b)
        row.add(key2(dx, dz))
      }
    }
    towerWall.set(y, row)
  }

  function towerOuter(angle, y) {
    const row = towerWall.get(y)
    if (!row) return null
    const ux = Math.cos(angle)
    const uz = Math.sin(angle)
    for (let r = 12; r >= 1; r -= 0.25) {
      const x = Math.round(LH_X + ux * r)
      const z = Math.round(LH_Z + uz * r)
      const dx = x - LH_X
      const dz = z - LH_Z
      if (row.has(key2(dx, dz))) return { x, z, dx, dz, r: Math.hypot(dx, dz) }
    }
    return null
  }

  function carveTowerWindow(angle, y0) {
    const ux = Math.cos(angle)
    const uz = Math.sin(angle)
    for (const dy of [0, 1]) {
      const y = y0 + dy
      const row = towerWall.get(y)
      if (!row) continue
      const outer = towerOuter(angle, y)
      if (!outer) continue
      const seen = new Set()
      let innerMost = null
      for (let r = outer.r; r > outer.r - 2.8; r -= 0.2) {
        const x = Math.round(LH_X + ux * r)
        const z = Math.round(LH_Z + uz * r)
        const dx = x - LH_X
        const dz = z - LH_Z
        const k = key2(dx, dz)
        if (!row.has(k) || seen.has(k)) continue
        const d = Math.hypot(dx, dz)
        const cosang = (dx * ux + dz * uz) / Math.max(d, 0.001)
        if (cosang < 0.93) continue
        seen.add(k)
        clear(x, y, z)
        innerMost = { x, z, r: d }
      }
      set(outer.x, y, outer.z, 'minecraft:blue_stained_glass')
      if (dy === 0 && innerMost) {
        for (let r = Math.max(1.35, innerMost.r - 0.5); r > 1.45; r -= 0.25) {
          const x = Math.round(LH_X + ux * r)
          const z = Math.round(LH_Z + uz * r)
          const dx = x - LH_X
          const dz = z - LH_Z
          const d = Math.hypot(dx, dz)
          const cosang = (dx * ux + dz * uz) / Math.max(d, 0.001)
          if (cosang < 0.94) continue
          if (row.has(key2(dx, dz))) continue
          if (d > R0(y) - 0.9) continue
          if ((x === LH_X && z === LH_Z) || (x === LH_X + 1 && z === LH_Z)) continue
          if (get(x, y, z) !== null) continue
          set(x, y, z, 'minecraft:sea_lantern')
          break
        }
      }
    }
    for (const yy of [y0 - 1, y0 + 2]) {
      const f = towerOuter(angle, yy)
      if (!f) continue
      set(f.x, yy, f.z, yy === y0 - 1 ? 'minecraft:stone_bricks' : 'minecraft:polished_andesite')
    }
  }

  const R0 = y => towerRadius(y)
  const QUARTER = Math.PI / 2
  const EIGHTH = Math.PI / 4
  const windowLevels = [
    { y: 14, angles: [0, QUARTER, 2 * QUARTER, 3 * QUARTER] },
    { y: 22, angles: [EIGHTH, 3 * EIGHTH, 5 * EIGHTH, 7 * EIGHTH] },
    { y: 30, angles: [0, QUARTER, 2 * QUARTER, 3 * QUARTER] },
    { y: 36, angles: [EIGHTH, 3 * EIGHTH, 5 * EIGHTH, 7 * EIGHTH] },
  ]
  for (const lv of windowLevels) {
    for (const a of lv.angles) carveTowerWindow(a, lv.y)
  }

  // Main tower door, facing east toward the path.
  set(35, 11, 36, 'minecraft:dark_oak_door[facing=east,half=lower,hinge=left,open=false,powered=false]')
  set(35, 12, 36, 'minecraft:dark_oak_door[facing=east,half=upper,hinge=left,open=false,powered=false]')
  for (const y of [11, 12]) {
    set(35, y, 35, 'minecraft:stone_bricks')
    set(35, y, 37, 'minecraft:stone_bricks')
  }
  set(35, 13, 35, 'minecraft:stone_bricks')
  set(35, 13, 36, 'minecraft:chiseled_stone_bricks')
  set(35, 13, 37, 'minecraft:stone_bricks')
  set(36, 11, 35, 'minecraft:lantern[hanging=false,waterlogged=false]')
  set(36, 11, 37, 'minecraft:lantern[hanging=false,waterlogged=false]')

  // Corbels and flared cornice under the gallery.
  for (const a of [0, EIGHTH, 2 * EIGHTH, 3 * EIGHTH, 4 * EIGHTH, 5 * EIGHTH, 6 * EIGHTH, 7 * EIGHTH]) {
    const ux = Math.cos(a)
    const uz = Math.sin(a)
    for (let r = 3.6; r <= 5.35; r += 0.2) {
      const x = Math.round(LH_X + ux * r)
      const z = Math.round(LH_Z + uz * r)
      const dx = x - LH_X
      const dz = z - LH_Z
      const d = Math.hypot(dx, dz)
      if (d <= towerRadius(40) + 0.2 || d > 5.35) continue
      if (has(x, 40, z)) continue
      set(x, 40, z, 'minecraft:stone_bricks')
    }
  }
  for (let dx = -6; dx <= 6; dx += 1) {
    for (let dz = -6; dz <= 6; dz += 1) {
      const d = Math.hypot(dx, dz)
      if (d <= towerRadius(41) + 0.2 || d > 5.25) continue
      const r = hash3(LH_X + dx, 41, LH_Z + dz, 1301)
      set(LH_X + dx, 41, LH_Z + dz, d > 4.65 ? (r < 0.6 ? 'minecraft:red_terracotta' : 'minecraft:stone_bricks') : r < 0.25 ? 'minecraft:red_terracotta' : 'minecraft:red_concrete')
    }
  }

  // Clip the corners of the deck, leaving room for the railing outside the walkway.
  const deck = []
  for (let dx = -7; dx <= 7; dx += 1) {
    for (let dz = -7; dz <= 7; dz += 1) {
      if (Math.abs(dx) + Math.abs(dz) > 11) continue
      deck.push([LH_X + dx, LH_Z + dz])
      if (dx === 1 && dz === 0) continue // Keep the ladder shaft inside the outline.
      const d = Math.hypot(dx, dz)
      let b
      if (d <= 4.45) {
        b = (dx + dz + 100) % 2 === 0 ? 'minecraft:polished_andesite' : 'minecraft:stone_bricks'
      } else if (d <= 6.75) {
        b = 'minecraft:spruce_planks'
        if (d > 6.35) b = 'minecraft:dark_oak_planks'
      } else {
        b = (dx + dz + 100) % 2 === 0 ? 'minecraft:stone_bricks' : 'minecraft:polished_andesite'
      }
      set(LH_X + dx, 42, LH_Z + dz, b)
    }
  }

  // Follow the deck edge so the bars share a side at every turn.
  for (const [x, z] of api.outline(deck)) {
    set(x, 43, z, 'minecraft:iron_bars')
    set(x, 44, z, 'minecraft:iron_bars')
  }

  // Door from the tower onto the gallery.
  set(LH_X + 4, 43, LH_Z, 'minecraft:dark_oak_door[facing=east,half=lower,hinge=left,open=false,powered=false]')
  set(LH_X + 4, 44, LH_Z, 'minecraft:dark_oak_door[facing=east,half=upper,hinge=left,open=false,powered=false]')
  for (const dz of [-1, 1]) {
    for (let y = 43; y <= 45; y += 1) set(LH_X + 4, y, LH_Z + dz, 'minecraft:stripped_dark_oak_wood[axis=y]')
  }
  set(LH_X + 4, 45, LH_Z, 'minecraft:dark_oak_planks')

  // Central log column, ladder to the gallery, and interior floor light.
  for (let y = 11; y <= 41; y += 1) set(LH_X, y, LH_Z, 'minecraft:stripped_spruce_log[axis=y]')
  for (let y = 11; y <= 43; y += 1) set(LH_X + 1, y, LH_Z, 'minecraft:ladder[facing=east,waterlogged=false]')
  set(LH_X + 2, 11, LH_Z + 2, 'minecraft:lantern[hanging=false,waterlogged=false]')

  // Glazed lantern room.
  const ringCell = (dx, dz) => {
    const d = Math.hypot(dx, dz)
    return d <= 3.35 && d > 2.35
  }
  const lanternOuter = (angle, y) => {
    const ux = Math.cos(angle)
    const uz = Math.sin(angle)
    for (let r = 5; r >= 1; r -= 0.25) {
      const x = Math.round(LH_X + ux * r)
      const z = Math.round(LH_Z + uz * r)
      if (ringCell(x - LH_X, z - LH_Z)) return { x, z }
    }
    return null
  }
  for (let y = 43; y <= 47; y += 1) {
    for (let dx = -4; dx <= 4; dx += 1) {
      for (let dz = -4; dz <= 4; dz += 1) {
        if (!ringCell(dx, dz)) continue
        let b
        if (y === 43) b = (dx + dz + 100) % 2 === 0 ? 'minecraft:stone_bricks' : 'minecraft:polished_andesite'
        else b = 'minecraft:light_blue_stained_glass'
        set(LH_X + dx, y, LH_Z + dz, b)
      }
    }
  }
  for (let y = 44; y <= 47; y += 1) {
    for (const a of [0, EIGHTH, 2 * EIGHTH, 3 * EIGHTH, 4 * EIGHTH, 5 * EIGHTH, 6 * EIGHTH, 7 * EIGHTH]) {
      const p = lanternOuter(a, y)
      if (p) set(p.x, y, p.z, 'minecraft:iron_bars')
    }
  }

  // Open the lantern room wall just inside the east gallery door.
  clear(LH_X + 3, 43, LH_Z)
  clear(LH_X + 3, 44, LH_Z)

  // Beacon-like sea lantern core inside the lantern room.
  set(LH_X, 43, LH_Z, 'minecraft:gold_block')
  for (let y = 44; y <= 47; y += 1) set(LH_X, y, LH_Z, 'minecraft:sea_lantern')
  for (const y of [45, 46]) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      set(LH_X + dx, y, LH_Z + dz, 'minecraft:sea_lantern')
    }
  }

  // Red dome roof with a white eave and a lightning-rod finial.
  const roofRows = [
    { y: 48, r: 4.85 },
    { y: 49, r: 4.05 },
    { y: 50, r: 3.20 },
    { y: 51, r: 2.30 },
    { y: 52, r: 1.40 },
    { y: 53, r: 0.60 },
  ]
  for (const row of roofRows) {
    const R = Math.ceil(row.r + 1)
    for (let dx = -R; dx <= R; dx += 1) {
      for (let dz = -R; dz <= R; dz += 1) {
        const d = Math.hypot(dx, dz)
        if (d > row.r) continue
        let b
        if (row.y === 48) b = d > 4.15 ? 'minecraft:smooth_quartz' : 'minecraft:red_concrete'
        else if (row.y === 50 || row.y === 53) b = 'minecraft:red_terracotta'
        else b = 'minecraft:red_concrete'
        set(LH_X + dx, row.y, LH_Z + dz, b)
      }
    }
  }
  set(LH_X, 54, LH_Z, 'minecraft:gold_block')
  set(LH_X, 55, LH_Z, 'minecraft:lightning_rod[facing=up,powered=false]')
  set(LH_X, 56, LH_Z, 'minecraft:lightning_rod[facing=up,powered=false]')

  // ---------------------------------------------------------------------------
  // 5. Keeper's cottage with the blue roof
  // ---------------------------------------------------------------------------

  const { x0, x1, z0, z1 } = COT

  // Foundation and timber floor.
  for (let x = x0; x <= x1; x += 1) {
    for (let z = z0; z <= z1; z += 1) {
      const edge = x === x0 || x === x1 || z === z0 || z === z1
      for (let y = 8; y <= 9; y += 1) {
        const r = hash3(x, y, z, 2100 + y)
        let b
        if (y === 8) b = r < 0.4 ? 'minecraft:stone_bricks' : r < 0.7 ? 'minecraft:mossy_stone_bricks' : r < 0.88 ? 'minecraft:cobblestone' : 'minecraft:andesite'
        else b = r < 0.42 ? 'minecraft:stone_bricks' : r < 0.62 ? 'minecraft:mossy_stone_bricks' : 'minecraft:polished_andesite'
        set(x, y, z, b)
      }
      const r = hash3(x, 10, z, 2110)
      let floor
      if (edge) floor = r < 0.55 ? 'minecraft:stone_bricks' : r < 0.78 ? 'minecraft:mossy_stone_bricks' : 'minecraft:polished_andesite'
      else if ((x - x0 === 1 || x - x0 === 10) && (z - z0 === 1 || z - z1 === -1)) floor = 'minecraft:dark_oak_planks'
      else floor = r < 0.14 ? 'minecraft:dark_oak_planks' : 'minecraft:spruce_planks'
      set(x, 10, z, floor)
    }
  }

  const isCorner = (x, z) => (x === x0 || x === x1) && (z === z0 || z === z1)

  // Walls: warm white plaster, dark timber plate, stripped dark oak corners.
  for (let x = x0; x <= x1; x += 1) {
    for (let z = z0; z <= z1; z += 1) {
      const edge = x === x0 || x === x1 || z === z0 || z === z1
      if (!edge) continue
      for (let y = 11; y <= 14; y += 1) {
        let b
        if (isCorner(x, z)) b = 'minecraft:stripped_dark_oak_wood[axis=y]'
        else if (y === 14) b = 'minecraft:dark_oak_planks'
        else b = 'minecraft:white_concrete'
        set(x, y, z, b)
      }
    }
  }

  // Windows on the long sides.
  for (const z of [z0, z1]) {
    for (const x of [51, 52, 55, 56]) {
      for (let y = 12; y <= 13; y += 1) set(x, y, z, 'minecraft:light_blue_stained_glass')
    }
  }
  // Windows on the gable ends.
  for (const x of [x0, x1]) {
    for (const z of [34, 40]) {
      for (let y = 12; y <= 13; y += 1) set(x, y, z, 'minecraft:light_blue_stained_glass')
    }
  }

  // Door and its timber surround (west gable).
  set(x0, 11, 37, 'minecraft:dark_oak_door[facing=west,half=lower,hinge=left,open=false,powered=false]')
  set(x0, 12, 37, 'minecraft:dark_oak_door[facing=west,half=upper,hinge=left,open=false,powered=false]')
  for (const z of [36, 38]) {
    for (let y = 11; y <= 13; y += 1) set(x0, y, z, 'minecraft:stripped_dark_oak_wood[axis=y]')
  }
  set(x0, 13, 37, 'minecraft:dark_oak_planks')

  // Gable triangles (white plaster with an attic window at each end).
  for (const x of [x0, x1]) {
    for (let dy = 0; dy <= 5; dy += 1) {
      const y = 15 + dy
      for (let z = z0 + dy; z <= z1 - dy; z += 1) set(x, y, z, 'minecraft:white_concrete')
    }
    set(x, 15, 37, 'minecraft:dark_oak_planks')
    set(x, 16, 37, 'minecraft:light_blue_stained_glass')
    set(x, 17, 37, 'minecraft:light_blue_stained_glass')
    set(x, 18, 37, 'minecraft:dark_oak_planks')
  }

  // Blue shingled roof, one-block overhang all round.
  const roofAt = y => {
    const dy = y - 15
    return { zN: 31 + dy, zS: 43 - dy, dy }
  }
  for (let y = 15; y <= 21; y += 1) {
    const { zN, zS } = roofAt(y)
    let b
    if (y === 15 || y === 18 || y === 21) b = 'minecraft:blue_concrete'
    else b = 'minecraft:lapis_block'
    for (let x = x0 - 1; x <= x1 + 1; x += 1) {
      set(x, y, zN, b)
      if (zS !== zN) set(x, y, zS, b)
    }
  }

  // Brick chimney with a lit campfire on top.
  for (let y = 10; y <= 23; y += 1) {
    const b = (y % 4 === 3) ? 'minecraft:mud_bricks' : 'minecraft:bricks'
    set(56, y, 35, b)
  }
  set(56, 24, 35, 'minecraft:campfire[facing=south,lit=true,signal_fire=false,waterlogged=false]')

  // Little blue porch canopy over the door, with fence posts and two lanterns.
  for (const z of [35, 39]) {
    for (let y = 10; y <= 13; y += 1) set(47, y, z, 'minecraft:dark_oak_fence')
  }
  for (let z = 35; z <= 39; z += 1) set(47, 14, z, 'minecraft:blue_concrete')
  set(47, 13, 36, 'minecraft:lantern[hanging=true,waterlogged=false]')
  set(47, 13, 38, 'minecraft:lantern[hanging=true,waterlogged=false]')
  set(47, 9, 37, 'minecraft:stone_brick_stairs[facing=east,half=bottom,shape=straight,waterlogged=false]')
  clear(47, 10, 37)

  // Flower boxes, potted flowers, barrels and a small bench.
  for (const [z, xa, xb] of [[31, 51, 52], [31, 55, 56], [43, 51, 52], [43, 55, 56]]) {
    for (let x = xa; x <= xb; x += 1) set(x, 11, z, 'minecraft:dark_oak_slab[type=bottom]')
  }
  set(51, 12, 31, 'minecraft:potted_red_tulip')
  set(56, 12, 31, 'minecraft:potted_azure_bluet')
  set(51, 12, 43, 'minecraft:potted_poppy')
  set(56, 12, 43, 'minecraft:potted_oxeye_daisy')

  set(49, 10, 43, 'minecraft:barrel[facing=up,open=false]')
  set(49, 11, 43, 'minecraft:barrel[facing=up,open=false]')
  set(50, 10, 43, 'minecraft:barrel[facing=up,open=false]')
  set(53, 10, 43, 'minecraft:dark_oak_stairs[facing=north,half=bottom,shape=straight,waterlogged=false]')
  set(54, 10, 43, 'minecraft:dark_oak_stairs[facing=north,half=bottom,shape=straight,waterlogged=false]')

  // A lantern and a few stores inside the cottage.
  set(54, 11, 37, 'minecraft:lantern[hanging=false,waterlogged=false]')
  set(57, 11, 40, 'minecraft:barrel[facing=up,open=false]')
  set(58, 11, 40, 'minecraft:barrel[facing=up,open=false]')

  // ---------------------------------------------------------------------------
  // 6. The keeper's vegetable plot beside the cottage
  // ---------------------------------------------------------------------------

  const cropRows = [
    'minecraft:wheat[age=7]',
    'minecraft:carrots[age=7]',
    'minecraft:wheat[age=7]',
    'minecraft:potatoes[age=7]',
    'minecraft:wheat[age=7]',
  ]

  for (let z = 34; z <= 40; z += 1) {
    for (let x = 61; x <= 63; x += 1) {
      if (x === 62 && z >= 35 && z <= 39) {
        clear(x, 9, z)
        set(x, 8, z, 'minecraft:water[level=0]')
      } else {
        set(x, 9, z, 'minecraft:farmland[moisture=7]')
        const crop = cropRows[(z + (x === 63 ? 2 : 0)) % cropRows.length]
        set(x, 10, z, crop)
      }
    }
  }
  set(62, 10, 42, 'minecraft:composter[level=6]')
  set(60, 10, 42, 'minecraft:barrel[facing=up,open=false]')

  // ---------------------------------------------------------------------------
  // 7. Reefs: rugged rock islets and underwater shelves
  // ---------------------------------------------------------------------------

  const reefCells = new Set()
  const reefColumns = new Map()
  const coralTypes = ['minecraft:tube_coral_block', 'minecraft:brain_coral_block', 'minecraft:bubble_coral_block', 'minecraft:horn_coral_block', 'minecraft:fire_coral_block']
  const coralFans = ['minecraft:tube_coral_fan', 'minecraft:brain_coral_fan', 'minecraft:bubble_coral_fan', 'minecraft:horn_coral_fan']

  for (const reef of REEF_DEFS) {
    const R = Math.ceil(reef.r + 2.0)
    for (let dx = -R; dx <= R; dx += 1) {
      for (let dz = -R; dz <= R; dz += 1) {
        const x = reef.x + dx
        const z = reef.z + dz
        if (x < 1 || x >= SX - 1 || z < 1 || z >= SZ - 1) continue
        const idx = cellIdx(x, z)
        if (landTop[idx] >= 0) continue
        const sd = seabed[idx]
        if (sd < 1) continue
        const k = `${x},${z}`
        const wobble = (noise2(x * 0.47 + reef.seed * 0.19, z * 0.47 - reef.seed * 0.11, reef.seed) - 0.5) * 1.1
        const d = Math.hypot(dx, dz) + wobble

        if (d <= reef.r) {
          const t = 1 - d / reef.r
          const peakScale = 0.86 + 0.28 * noise2(x * 0.41 + 3.7, z * 0.41 - 1.9, reef.seed + 5)
          const topY = Math.min(10, Math.max(sd + 1, Math.round(sd + (reef.peak - sd) * Math.pow(t, 0.82) * peakScale)))
          for (let y = sd + 1; y <= topY; y += 1) {
            const r = hash3(x, y, z, reef.seed + 9)
            let b
            if (y === topY && topY >= 7) {
              b = r < 0.38 ? 'minecraft:mossy_cobblestone' : r < 0.70 ? 'minecraft:stone' : r < 0.88 ? 'minecraft:andesite' : 'minecraft:tuff'
            } else if (y >= topY - 1 && topY <= 5) {
              b = r < 0.30 ? 'minecraft:prismarine' : r < 0.55 ? 'minecraft:cobblestone' : r < 0.78 ? 'minecraft:stone' : r < 0.9 ? 'minecraft:mossy_cobblestone' : 'minecraft:gravel'
            } else {
              b = r < 0.30 ? 'minecraft:stone' : r < 0.52 ? 'minecraft:andesite' : r < 0.70 ? 'minecraft:cobblestone' : r < 0.82 ? 'minecraft:tuff' : r < 0.92 ? 'minecraft:mossy_cobblestone' : 'minecraft:basalt'
            }
            set(x, y, z, b)
          }
          reefCells.add(k)
          reefColumns.set(k, { x, z, topY, reef })
        } else if (d <= reef.r + 1.45) {
          const r = noise2(x * 0.5 + 8.1, z * 0.5 - 3.3, reef.seed + 13)
          if (r > 0.36 && sd + 1 < SEA) {
            const rr = hash3(x, sd + 1, z, reef.seed + 17)
            let b
            if (rr < 0.28) b = 'minecraft:prismarine'
            else if (rr < 0.44) b = 'minecraft:cobblestone'
            else if (rr < 0.62) b = 'minecraft:gravel'
            else if (rr < 0.80) b = 'minecraft:stone'
            else b = 'minecraft:mossy_cobblestone'
            set(x, sd + 1, z, b)
            reefCells.add(k)
            if (!reefColumns.has(k)) reefColumns.set(k, { x, z, topY: sd + 1, reef, shelf: true })
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 8. Underwater life: coral, sea pickles, kelp and seagrass
  // ---------------------------------------------------------------------------

  for (const col of reefColumns.values()) {
    const { x, z, topY, reef } = col
    if (topY >= 5) continue
    const r = hash3(x, topY, z, 3101)
    const r2 = hash3(x, topY + 1, z, 3102)
    if (r < 0.22 && topY + 1 <= 5) {
      const ctype = coralTypes[Math.floor(hash3(reef.x, reef.z, 0, 3103 + Math.floor(r * 100)) * coralTypes.length) % coralTypes.length]
      set(x, topY + 1, z, ctype)
      if (r2 < 0.5 && topY + 2 <= 5) {
        const fan = coralFans[Math.floor(hash3(x, z, 0, 3104 + Math.floor(r2 * 100)) * coralFans.length) % coralFans.length]
        set(x, topY + 2, z, fan)
      }
    } else if (r < 0.31 && topY + 1 <= 5) {
      set(x, topY + 1, z, `minecraft:sea_pickle[pickles=${1 + (Math.floor(r2 * 4) % 4)},waterlogged=true]`)
    }
  }

  for (let x = 1; x < SX - 1; x += 1) {
    for (let z = 1; z < SZ - 1; z += 1) {
      const idx = cellIdx(x, z)
      const sd = seabed[idx]
      if (sd < 1) continue
      if (reefCells.has(`${x},${z}`)) continue
      if (get(x, SEA, z) !== 'minecraft:water[level=0]') continue
      const q = islandQ(x, z)
      const h = hash3(x, 0, z, 3107)

      if (sd <= 2 && q > 1.06 && h < 0.042) {
        const height = 2 + Math.floor(h * 3 * 137 % 3)
        const topY = Math.min(5, sd + height)
        for (let y = sd + 1; y < topY; y += 1) set(x, y, z, 'minecraft:kelp_plant')
        set(x, topY, z, 'minecraft:kelp')
      } else if (sd <= 4 && h > 0.042 && h < 0.042 + 0.085) {
        set(x, sd + 1, z, 'minecraft:seagrass')
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 9. Waves and sea foam (only touches open water cells on the surface)
  // ---------------------------------------------------------------------------

  const isWaterSurface = (x, z) => get(x, SEA, z) === 'minecraft:water[level=0]'

  const foamBlock = r => {
    if (r < 0.44) return 'minecraft:white_stained_glass'
    if (r < 0.66) return 'minecraft:white_concrete'
    if (r < 0.88) return 'minecraft:white_stained_glass'
    return 'minecraft:light_blue_stained_glass'
  }

  // 9a. Surf lines following the shoreline.
  for (let x = 1; x < SX - 1; x += 1) {
    for (let z = 1; z < SZ - 1; z += 1) {
      if (!isWaterSurface(x, z)) continue
      const q = islandQ(x, z)
      if (q <= 1.0 || q > 1.16) continue
      const theta = Math.atan2(z - ISLE_Z, x - ISLE_X)
      const v =
        q * 38 +
        2.2 * Math.sin(theta * 5 + 0.7) +
        1.2 * Math.sin(theta * 9 - 1.3) +
        (noise2(x * 0.3 + 2.2, z * 0.3 - 6.1, 201) - 0.5) * 3.0
      const frac = v - Math.floor(v)
      const strength = q < 1.035 ? 0.34 : q < 1.08 ? 0.22 : 0.10
      if (frac < strength && hashInt(x, z, 202) < 0.9) {
        const fr = hashInt(x, z, 203)
        set(x, SEA, z, fr < 0.55 ? 'minecraft:white_stained_glass' : fr < 0.93 ? 'minecraft:white_concrete' : 'minecraft:light_blue_stained_glass')
      }
    }
  }

  // 9b. Foam collars and spray around every reef.
  for (const reef of REEF_DEFS) {
    const R = Math.ceil(reef.r + 2.2)
    for (let dx = -R; dx <= R; dx += 1) {
      for (let dz = -R; dz <= R; dz += 1) {
        const x = reef.x + dx
        const z = reef.z + dz
        if (x < 1 || x >= SX - 1 || z < 1 || z >= SZ - 1) continue
        const d = Math.hypot(dx, dz)
        if (d < reef.r * 0.55 || d > reef.r + 1.9) continue
        const ang = Math.atan2(dz, dx)
        const v = d * 1.75 - ang * 1.15 + (noise2(x * 0.45, z * 0.45, reef.seed + 31) - 0.5) * 2.0
        const frac = v - Math.floor(v)
        if (isWaterSurface(x, z) && frac < 0.60) {
          set(x, SEA, z, foamBlock(hashInt(x, z, reef.seed + 33)))
          if (d < reef.r + 0.8 && hashInt(x, z, reef.seed + 35) < 0.15 && !has(x, 7, z)) {
            set(x, 7, z, 'minecraft:white_stained_glass')
          }
        }
      }
    }
  }

  // 9c. Stylised open-water wave crests: a bright arc with a lighter echo.
  for (const arc of WAVE_ARCS) {
    const R = Math.ceil(arc.r + 2.2)
    for (let dx = -R; dx <= R; dx += 1) {
      for (let dz = -R; dz <= R; dz += 1) {
        const x = arc.x + dx
        const z = arc.z + dz
        if (x < 1 || x >= SX - 1 || z < 1 || z >= SZ - 1) continue
        if (!isWaterSurface(x, z)) continue
        const d = Math.hypot(dx, dz)
        const ang0 = Math.atan2(dz, dx)
        const ang = ang0 + (ang0 + Math.PI < arc.a0 ? 2 * Math.PI : 0)
        if (ang < arc.a0 || ang > arc.a1) continue

        const band = Math.abs(d - arc.r)
        if (band <= 0.58) {
          const wobble = (noise2(x * 0.6 + 3.1, z * 0.6 - 4.4, arc.seed) - 0.5) * 0.35
          if (band + wobble <= 0.55 && hashInt(x, z, arc.seed + 1) < 0.92) {
            set(x, SEA, z, foamBlock(hashInt(x, z, arc.seed + 2)))
            if (hashInt(x, z, arc.seed + 3) < 0.10 && !has(x, 7, z)) set(x, 7, z, 'minecraft:white_stained_glass')
          }
        } else if (Math.abs(d - (arc.r + 1.35)) <= 0.32) {
          const r = hashInt(x, z, arc.seed + 5)
          if (r < 0.56) {
            set(x, SEA, z, r < 0.36 ? 'minecraft:white_stained_glass' : 'minecraft:light_blue_stained_glass')
          }
        }
      }
    }
  }

  return { structure, metadata: { name: 'island-lighthouse' } }
}
