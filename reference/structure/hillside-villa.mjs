// Hillside villa with a terraced garden, an infinity pool and a cantilevered upper floor.
// Dimensions in blocks: 42 x 20 x 30 (width x height x depth).

const SIZE = [42, 20, 30]
const [X, Y, Z] = SIZE

// ---------- 调色板 ----------
const AIR = 'minecraft:air'
const WHITE = 'minecraft:white_concrete'
const LGRAY = 'minecraft:light_gray_concrete'
const GRAY = 'minecraft:gray_concrete'
const BLACK = 'minecraft:black_concrete'
const SMOOTH_STONE = 'minecraft:smooth_stone'
const STONE = 'minecraft:stone'
const STONE_BRICKS = 'minecraft:stone_bricks'
const MOSSY_BRICKS = 'minecraft:mossy_stone_bricks'
const COBBLED_DEEP = 'minecraft:cobbled_deepslate'
const DEEP_TILES = 'minecraft:deepslate_tiles'
const TUFF = 'minecraft:tuff'
const ANDESITE = 'minecraft:andesite'
const DIRT = 'minecraft:dirt'
const COARSE_DIRT = 'minecraft:coarse_dirt'
const GRAVEL = 'minecraft:gravel'
const GRASS = 'minecraft:grass_block[snowy=false]'
const MOSS = 'minecraft:moss_block'
const QUARTZ = 'minecraft:smooth_quartz'
const OAK = 'minecraft:oak_planks'
const DARK_OAK = 'minecraft:dark_oak_planks'
const SPRUCE_PLANK = 'minecraft:spruce_planks'
const OAK_LOG_Y = 'minecraft:stripped_oak_log[axis=y]'
const OAK_LOG_X = 'minecraft:stripped_oak_log[axis=x]'
const OAK_LOG_Z = 'minecraft:stripped_oak_log[axis=z]'
const SPRUCE_LOG_Y = 'minecraft:spruce_log[axis=y]'
const SPRUCE_LOG_X = 'minecraft:spruce_log[axis=x]'
const SPRUCE_LOG_Z = 'minecraft:spruce_log[axis=z]'
const GLASS = 'minecraft:glass'
const PANE = 'minecraft:glass_pane'
const WATER = 'minecraft:water[level=0]'
const WHITE_WOOL = 'minecraft:white_wool'
const LGRAY_WOOL = 'minecraft:light_gray_wool'
const GRAY_WOOL = 'minecraft:gray_wool'
const YELLOW_WOOL = 'minecraft:yellow_wool'
const WHITE_CARPET = 'minecraft:white_carpet'
const LGRAY_CARPET = 'minecraft:light_gray_carpet'
const GRAY_CARPET = 'minecraft:gray_carpet'
const YELLOW_CARPET = 'minecraft:yellow_carpet'
const END_ROD_DOWN = 'minecraft:end_rod[facing=down]'
const END_ROD_UP = 'minecraft:end_rod[facing=up]'
const LANTERN = 'minecraft:lantern[hanging=false]'
const LANTERN_HANGING = 'minecraft:lantern[hanging=true]'
const LEAF_AZALEA = 'minecraft:azalea_leaves[persistent=true]'
const LEAF_OAK = 'minecraft:oak_leaves[persistent=true]'
const LEAF_FLOWER = 'minecraft:flowering_azalea_leaves[persistent=true]'
const SHORT_GRASS = 'minecraft:short_grass'
const TALL_GRASS_LOW = 'minecraft:tall_grass[half=lower]'
const TALL_GRASS_UP = 'minecraft:tall_grass[half=upper]'
const FERN = 'minecraft:fern'
const PINK_TULIP = 'minecraft:pink_tulip'
const PINK_PETALS = 'minecraft:pink_petals[facing=north,flower_amount=3]'
const AZALEA = 'minecraft:azalea'
const FLOWERING_AZALEA = 'minecraft:flowering_azalea'
const POTTED_FERN = 'minecraft:potted_fern'
const POTTED_AZALEA = 'minecraft:potted_azalea_bush'
const WATER_CAULDRON = 'minecraft:water_cauldron[level=3]'
const TERRACOTTA_LIGHT_BLUE = 'minecraft:light_blue_terracotta'
const PRISMARINE = 'minecraft:prismarine'
const SEA_LANTERN = 'minecraft:sea_lantern'
const FROGLIGHT = 'minecraft:ochre_froglight[axis=y]'
const WATER_CAULDRON_TOP = 'minecraft:water_cauldron[level=3]'

const slab = type => `minecraft:oak_slab[type=${type}]`
const darkSlab = type => `minecraft:dark_oak_slab[type=${type}]`
const stairs = (facing, half = 'bottom') =>
  `minecraft:oak_stairs[facing=${facing},half=${half},shape=straight]`
const door = (half, hinge, facing = 'south') =>
  `minecraft:oak_door[facing=${facing},half=${half},hinge=${hinge},open=false,powered=false]`
const bed = (part, facing = 'west') =>
  `minecraft:${facing === 'west' ? 'white_bed' : 'white_bed'}[facing=${facing},part=${part},occupied=false]`

// 确定性哈希，保证每次生成的植被布局一致
function hash(x, y, z) {
  let h = (Math.round(x) * 374761393 + Math.round(y) * 668265263 + Math.round(z) * 2147483647) | 0
  h = (h ^ (h >> 13)) * 1274126177
  return ((h ^ (h >> 16)) >>> 0)
}

export default function build(api) {
  const structure = api.createStructure(SIZE)

  const inBounds = (x, y, z) => x >= 0 && x < X && y >= 0 && y < Y && z >= 0 && z < Z
  const set = (x, y, z, block) => {
    x = Math.round(x)
    y = Math.round(y)
    z = Math.round(z)
    if (!inBounds(x, y, z)) return
    api.setBlock(structure, [x, y, z], block)
  }
  const fill = (x1, y1, z1, x2, y2, z2, block) => {
    for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x += 1)
      for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y += 1)
        for (let z = Math.min(z1, z2); z <= Math.max(z1, z2); z += 1) set(x, y, z, block)
  }
  const isOpen = (x, y, z) => {
    if (!inBounds(x, y, z)) return false
    const b = structure.getBlock([x, y, z])
    if (!b) return true
    return b.state.getName().toString() === 'minecraft:air'
  }
  const setIfOpen = (x, y, z, block) => {
    if (isOpen(x, y, z)) set(x, y, z, block)
  }
  const pick = (x, y, z, entries) => {
    const total = entries.reduce((s, e) => s + e[0], 0)
    let n = hash(x, y, z) % total
    for (const [w, b] of entries) {
      if (n < w) return b
      n -= w
    }
    return entries[entries.length - 1][1]
  }
  const inRect = (x, z, x1, x2, z1, z2) => x >= x1 && x <= x2 && z >= z1 && z <= z2
  const inBox = (x, y, z, b) =>
    !b || (x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2 && z >= b.z1 && z <= b.z2)

  // ============================================================
  // 1. Stone base and grass
  // ============================================================
  for (let x = 0; x < X; x += 1) {
    for (let z = 0; z < Z; z += 1) {
      set(x, 0, z, DEEP_TILES)
      set(x, 1, z, pick(x, 1, z, [[7, STONE_BRICKS], [2, MOSSY_BRICKS], [1, COBBLED_DEEP]]))
      set(x, 2, z, pick(x, 2, z, [[8, STONE_BRICKS], [1, MOSSY_BRICKS], [1, COBBLED_DEEP]]))
      set(x, 3, z, SMOOTH_STONE)
      set(x, 4, z, GRASS)
    }
  }
  // 基座外立面的竖向深色壁柱，让挡土墙有节奏
  for (let x = 3; x <= 39; x += 6) {
    for (let y = 1; y <= 3; y += 1) {
      set(x, y, 29, DEEP_TILES)
      set(x, y, 0, DEEP_TILES)
    }
  }
  for (let z = 4; z <= 27; z += 6) {
    for (let y = 1; y <= 3; y += 1) {
      set(0, y, z, DEEP_TILES)
      set(41, y, z, COBBLED_DEEP)
    }
  }

  // ============================================================
  // 2. Rear hillside at z = 0..6 with a path through the rock at x = 15..19
  // ============================================================
  const hillBase = [10, 9, 8, 7, 6, 6, 5] // z = 0..6 的基础顶面方块层
  const rawHill = (x, z) => {
    const base = hillBase[z]
    const wave = Math.round(1.25 * Math.sin(x * 0.52 + 0.7) + 0.85 * Math.cos(x * 0.27 + z * 0.9))
    let h = base + wave
    if (z >= 5) h = Math.min(h, 6)
    if (x >= 34 && z >= 5) h = Math.min(h, 5)
    return Math.max(4, Math.min(12, h))
  }
  const hMap = Array.from({ length: X }, (_, x) => Array.from({ length: 7 }, (_, z) => rawHill(x, z)))
  // 入口两侧石壁略高于相邻山体，形成干净的切口
  for (let z = 0; z <= 6; z += 1) {
    const leftTop = Math.max(hMap[13][z], hMap[14][z], 5)
    const rightTop = Math.max(hMap[20][z], hMap[21][z], 5)
    hMap[14][z] = leftTop
    hMap[20][z] = rightTop
    hMap[13][z] = Math.min(hMap[13][z], leftTop)
    hMap[21][z] = Math.min(hMap[21][z], rightTop)
  }
  for (let x = 0; x < X; x += 1) {
    for (let z = 0; z <= 6; z += 1) {
      if (x >= 15 && x <= 19) continue
      const h = hMap[x][z]
      const isCutWall = x === 14 || x === 20
      for (let y = 4; y <= h; y += 1) {
        if (isCutWall) {
          set(x, y, z, pick(x * 3, y, z * 5, [[7, STONE_BRICKS], [2, MOSSY_BRICKS], [1, COBBLED_DEEP]]))
        } else if (y === h) {
          // 山顶与缓坡以草和苔藓为主，陡处露出石块
          const nearBack = z <= 2
          set(x, y, z, pick(x, y, z, nearBack
            ? [[5, GRASS], [3, MOSS], [1, TUFF], [1, STONE]]
            : [[6, GRASS], [3, MOSS], [1, COARSE_DIRT]]))
        } else if (y >= h - 2) {
          set(x, y, z, pick(x, y, z, [[4, DIRT], [3, COARSE_DIRT], [2, TUFF]]))
        } else {
          set(x, y, z, pick(x, y, z, [[4, TUFF], [3, STONE], [2, ANDESITE], [1, COBBLED_DEEP]]))
        }
      }
    }
  }
  // 入口切道地面：中间石板，两侧苔藓与碎石
  for (let z = 0; z <= 6; z += 1) {
    for (let x = 15; x <= 19; x += 1) {
      if (x === 15 || x === 19) set(x, 4, z, z % 2 === 0 ? MOSS : GRAVEL)
      else set(x, 4, z, pick(x, 4, z, [[3, SMOOTH_STONE], [2, STONE_BRICKS]]))
    }
  }
  set(15, 5, 2, LANTERN)
  set(19, 5, 4, LANTERN)
  set(16, 4, 6, SMOOTH_STONE)
  set(19, 4, 6, SMOOTH_STONE)

  // ============================================================
  // 3. Paving and infinity pool
  // ============================================================
  // 建筑下层地面与门槛（整块石英地面）
  fill(6, 4, 7, 23, 4, 22, QUARTZ)

  // 木平台：右侧露台 + 正面露台
  fill(24, 4, 7, 33, 4, 26, OAK)
  fill(7, 4, 23, 23, 4, 26, OAK)
  // 平台边框
  for (let x = 24; x <= 32; x += 1) set(x, 4, 7, SMOOTH_STONE)
  for (let x = 7; x <= 33; x += 1) set(x, 4, 27, SMOOTH_STONE)
  for (let z = 23; z <= 26; z += 1) set(7, 4, z, DARK_OAK)
  for (let x = 7; x <= 32; x += 1) set(x, 4, 26, DARK_OAK)
  for (let z = 12; z <= 25; z += 1) set(24, 4, z, DARK_OAK)
  // 露台上几条深色木板分隔线
  for (let z = 12; z <= 25; z += 1) if (z % 4 === 0) for (let x = 25; x <= 31; x += 1) set(x, 4, z, SPRUCE_PLANK)
  // 门槛与正面石板路
  for (let z = 23; z <= 24; z += 1) for (let x = 17; x <= 18; x += 1) set(x, 4, z, DARK_OAK)
  for (let z = 27; z <= 29; z += 1) for (let x = 17; x <= 18; x += 1) set(x, 4, z, SMOOTH_STONE)

  // 泳池：水面与平台齐平（水方块 y=2..4，水面高度 5）
  const POOL_X1 = 34
  const POOL_X2 = 39
  const POOL_Z1 = 8
  const POOL_Z2 = 26
  // 池底瓷砖
  for (let x = POOL_X1; x <= POOL_X2; x += 1) {
    for (let z = POOL_Z1; z <= POOL_Z2; z += 1) {
      let b = TERRACOTTA_LIGHT_BLUE
      if (x === POOL_X1 || x === POOL_X2 || z === POOL_Z1 || z === POOL_Z2) b = PRISMARINE
      if (x === 37 && z >= 10 && z <= 24) b = QUARTZ
      if ((z === 12 || z === 16 || z === 20 || z === 24) && (x === 36 || x === 38)) b = SEA_LANTERN
      set(x, 1, z, b)
      set(x, 2, z, WATER)
      set(x, 3, z, WATER)
      set(x, 4, z, WATER)
    }
  }
  // 池壁内侧浅青色瓷砖
  for (let z = POOL_Z1 - 1; z <= POOL_Z2 + 1; z += 1) {
    for (let y = 1; y <= 3; y += 1) {
      set(33, y, z, PRISMARINE)
    }
  }
  for (let x = POOL_X1; x <= 40; x += 1) {
    for (let y = 1; y <= 3; y += 1) {
      set(x, y, POOL_Z1 - 1, PRISMARINE)
      set(x, y, POOL_Z2 + 1, PRISMARINE)
    }
  }
  // 北端浅水平台（水下坐凳）
  for (let x = 34; x <= 36; x += 1) {
    for (let z = 8; z <= 9; z += 1) {
      set(x, 2, z, QUARTZ)
      set(x, 3, z, QUARTZ)
      set(x, 4, z, WATER)
    }
  }
  // 无边溢水槽：x=40 比泳池低一格，外沿石墙 x=41
  for (let z = POOL_Z1; z <= POOL_Z2; z += 1) {
    set(40, 0, z, PRISMARINE)
    set(40, 1, z, WATER)
    set(40, 2, z, WATER)
    set(40, 3, z, WATER)
    set(40, 4, z, AIR)
    set(41, 0, z, DEEP_TILES)
    set(41, 1, z, STONE_BRICKS)
    set(41, 2, z, pick(41, 2, z, [[3, STONE_BRICKS], [1, MOSSY_BRICKS]]))
    set(41, 3, z, SMOOTH_STONE)
    set(41, 4, z, QUARTZ)
  }
  for (const z of [POOL_Z1 - 1, POOL_Z2 + 1]) {
    set(40, 0, z, PRISMARINE)
    for (let y = 1; y <= 3; y += 1) set(40, y, z, PRISMARINE)
    set(40, 4, z, QUARTZ)
    set(41, 0, z, DEEP_TILES)
    set(41, 1, z, STONE_BRICKS)
    set(41, 2, z, STONE_BRICKS)
    set(41, 3, z, SMOOTH_STONE)
    set(41, 4, z, QUARTZ)
  }
  // 池边压顶
  for (let z = 7; z <= 27; z += 1) set(33, 4, z, QUARTZ)
  for (let x = 34; x <= 41; x += 1) {
    set(x, 4, 7, QUARTZ)
    set(x, 4, 27, QUARTZ)
  }

  // 正面花园与泳池侧前缘铺地
  for (let x = 34; x <= 41; x += 1) {
    for (let z = 28; z <= 29; z += 1) set(x, 4, z, GRAVEL)
  }
  for (let x = 7; x <= 33; x += 1) {
    if (x === 17 || x === 18) continue
    for (let z = 28; z <= 29; z += 1) {
      if (hash(x, 4, z) % 5 === 0) set(x, 4, z, MOSS)
    }
  }

  // ============================================================
  // 4. Lower floor shell (x = 6..23, z = 7..22, walls at y = 5..9)
  // ============================================================
  // 下层四周白墙
  for (let y = 5; y <= 9; y += 1) {
    for (let x = 6; x <= 23; x += 1) {
      set(x, y, 7, WHITE)
      set(x, y, 22, WHITE)
    }
    for (let z = 7; z <= 22; z += 1) {
      set(6, y, z, WHITE)
      set(23, y, z, WHITE)
    }
  }
  // 转角与结构原木柱
  for (const [x, z] of [[6, 7], [23, 7], [6, 22], [23, 22]]) {
    for (let y = 5; y <= 9; y += 1) set(x, y, z, OAK_LOG_Y)
  }
  // 南立面 z=22：落地玻璃 + 两格宽推拉门洞
  for (let y = 5; y <= 9; y += 1) {
    for (let x = 8; x <= 12; x += 1) set(x, y, 22, PANE)
    for (let x = 14; x <= 15; x += 1) set(x, y, 22, PANE)
    for (let x = 17; x <= 18; x += 1) set(x, y, 22, AIR)
    set(13, y, 22, OAK_LOG_Y)
    set(16, y, 22, OAK_LOG_Y)
    set(19, y, 22, OAK_LOG_Y)
  }
  // 楼梯间东侧竖窗（南立面最右）
  for (let y = 6; y <= 9; y += 1) set(21, y, 22, PANE)
  // 西立面 x=6
  for (let y = 5; y <= 9; y += 1) set(6, y, 14, OAK_LOG_Y)
  for (let z = 8; z <= 13; z += 1) set(6, 6, z, OAK_LOG_Z)
  for (let z = 9; z <= 12; z += 1) for (let y = 7; y <= 8; y += 1) set(6, y, z, PANE)
  for (let z = 19; z <= 21; z += 1) for (let y = 5; y <= 9; y += 1) set(6, y, z, PANE)
  // 北立面 z=7：厨房横窗、入口双门与两侧玻璃
  for (let x = 12; x <= 14; x += 1) for (let y = 6; y <= 8; y += 1) set(x, y, 7, PANE)
  for (let y = 5; y <= 9; y += 1) {
    set(15, y, 7, OAK_LOG_Y)
    set(20, y, 7, OAK_LOG_Y)
    set(16, y, 7, PANE)
    set(19, y, 7, PANE)
  }
  set(17, 5, 7, door('lower', 'left'))
  set(17, 6, 7, door('upper', 'left'))
  set(18, 5, 7, door('lower', 'right'))
  set(18, 6, 7, door('upper', 'right'))
  for (let y = 7; y <= 8; y += 1) set(21, y, 7, PANE)
  // 东立面 x=23：下部窄厨窗 + 一整条楼梯玻璃
  for (let y = 5; y <= 9; y += 1) {
    set(23, y, 13, OAK_LOG_Y)
    set(23, y, 16, OAK_LOG_Y)
    set(23, y, 18, OAK_LOG_Y)
    set(23, y, 21, OAK_LOG_Y)
  }
  for (let z = 9; z <= 11; z += 1) {
    for (let y = 7; y <= 8; y += 1) set(23, y, z, PANE)
    set(23, 6, z, OAK_LOG_Z)
  }
  for (let y = 6; y <= 9; y += 1) {
    for (const z of [14, 15, 17, 19, 20]) set(23, y, z, PANE)
  }

  // ============================================================
  // 5. Lower roof and upper floor slab (y = 10)
  // ============================================================
  // 露出的下层屋顶：浅灰混凝土屋面 + 屋顶花园
  fill(6, 10, 7, 13, 10, 22, LGRAY)
  fill(14, 10, 7, 23, 10, 11, LGRAY)
  // 上层楼板：橡木地板，同时作为露台与客厅的木吊顶
  fill(14, 10, 12, 33, 10, 26, OAK)
  // 楼梯井在二层楼板上的开口
  fill(20, 10, 13, 22, 10, 20, AIR)
  // 一层吊顶灯（嵌在木吊顶下方）
  const lowerDownlights = [
    [10, 9, 16], [15, 9, 16], [10, 9, 19], [15, 9, 19],
    [11, 9, 12], [16, 9, 12], [18, 9, 16], [18, 9, 11],
    [13, 9, 10], [14, 9, 10], [13, 9, 11], [14, 9, 11],
    [26, 9, 15], [30, 9, 17], [26, 9, 23], [30, 9, 24],
  ]
  for (const [x, y, z] of lowerDownlights) set(x, y, z, END_ROD_DOWN)

  // ============================================================
  // 6. Upper floor shell (x = 14..33, z = 12..26, walls at y = 11..15)
  // ============================================================
  for (let y = 11; y <= 15; y += 1) {
    for (let x = 14; x <= 33; x += 1) {
      set(x, y, 12, WHITE)
      set(x, y, 26, WHITE)
    }
    for (let z = 12; z <= 26; z += 1) {
      set(14, y, z, WHITE)
      set(33, y, z, WHITE)
    }
  }
  for (const [x, z] of [[14, 12], [33, 12], [14, 26], [33, 26]]) {
    for (let y = 11; y <= 15; y += 1) set(x, y, z, OAK_LOG_Y)
  }
  // 东立面 x=33：靠北留白墙，面向泳池的大玻璃分三段
  for (let y = 11; y <= 15; y += 1) {
    for (const z of [15, 16, 17, 19, 20, 21, 23, 24, 25]) set(33, y, z, PANE)
    set(33, y, 18, OAK_LOG_Y)
    set(33, y, 22, OAK_LOG_Y)
  }
  // 南立面 z=26：中间大玻璃 + 两端白墙（左端带横向长窗）
  for (let y = 11; y <= 15; y += 1) {
    // 左端 x=15..18：白墙，y=12..13 开 4 格宽横窗，y=11 为原木窗台
    for (let x = 15; x <= 18; x += 1) {
      set(x, y, 26, y === 12 || y === 13 ? PANE : WHITE)
      if (y === 11) set(x, 11, 26, OAK_LOG_X)
    }
    // 中段：楼梯井前 x=20..22，卧室 x=24..28
    for (const x of [20, 21, 22, 24, 25, 26, 27, 28]) set(x, y, 26, PANE)
    set(19, y, 26, OAK_LOG_Y)
    set(23, y, 26, OAK_LOG_Y)
    // 右端 x=29..32 留作完整白墙
    for (let x = 29; x <= 32; x += 1) set(x, y, 26, WHITE)
  }
  // 北立面 z=12：楼梯间大窗、更衣间小窗、卧室横窗
  for (let y = 11; y <= 15; y += 1) {
    for (let x = 20; x <= 22; x += 1) set(x, y, 12, PANE)
  }
  for (let x = 16; x <= 17; x += 1) {
    set(x, 12, 12, OAK_LOG_X)
    for (let y = 13; y <= 14; y += 1) set(x, y, 12, PANE)
  }
  for (let x = 26; x <= 31; x += 1) {
    set(x, 12, 12, OAK_LOG_X)
    for (let y = 13; y <= 14; y += 1) set(x, y, 12, PANE)
  }
  // 西立面 x=14：二层走廊尽头的玻璃窗
  for (let y = 11; y <= 15; y += 1) {
    for (let z = 23; z <= 25; z += 1) set(14, y, z, PANE)
  }

  // ============================================================
  // 7. Floating oak stairs (x = 20..22, z = 10..21)
  // ============================================================
  for (let i = 1; i <= 12; i += 1) {
    const z = 9 + i
    const y = 5 + Math.floor((i - 1) / 2)
    const type = i % 2 === 1 ? 'bottom' : 'top'
    for (let x = 20; x <= 22; x += 1) set(x, y, z, slab(type))
  }
  // 楼梯西侧阶梯玻璃栏板（前 8 级；上段由楼板边与墙体自然挡护）
  for (let i = 1; i <= 8; i += 1) {
    const z = 9 + i
    const y = 5 + Math.ceil(i / 2)
    set(19, y, z, PANE)
  }
  // 楼梯井上方的一列吊灯
  for (const y of [15, 14, 13]) set(21, y, 17, END_ROD_DOWN)
  for (const y of [15, 14]) set(21, y, 19, END_ROD_DOWN)

  // ============================================================
  // 8. Upper floor partitions and furniture
  // ============================================================
  // 楼梯井西侧墙（同时是更衣间的东墙）
  fill(19, 11, 13, 19, 15, 22, WHITE)
  // 更衣间南墙 z=22，中间开一扇橡木门
  fill(15, 11, 22, 19, 15, 22, WHITE)
  set(17, 11, 22, door('lower', 'left'))
  set(17, 12, 22, door('upper', 'left'))
  // 楼梯井东侧的橡木背景墙（卧室床头墙），z=20..21 为玻璃栏板
  for (let y = 11; y <= 15; y += 1) {
    for (let z = 13; z <= 19; z += 1) {
      const batten = z === 13 || z === 15 || z === 17 || z === 19
      set(23, y, z, batten ? OAK_LOG_Y : OAK)
    }
    for (let z = 20; z <= 21; z += 1) set(23, y, z, y <= 12 ? PANE : AIR)
  }
  // —— 更衣间（x=15..18, z=13..21）——
  for (let z = 14; z <= 20; z += 1) {
    for (let y = 11; y <= 12; y += 1) set(15, y, z, OAK)
    set(15, 13, z, OAK_LOG_Z)
  }
  for (let x = 16; x <= 18; x += 1) {
    for (let y = 11; y <= 12; y += 1) set(x, y, 13, OAK)
  }
  // 更衣间小地毯与矮凳
  for (let x = 16; x <= 18; x += 1) {
    for (let z = 16; z <= 20; z += 1) {
      const edge = x === 16 || x === 18 || z === 16 || z === 20
      set(x, 11, z, edge ? LGRAY_CARPET : WHITE_CARPET)
    }
  }
  set(17, 11, 19, LGRAY_WOOL)
  set(17, 15, 18, END_ROD_DOWN)

  // —— 卧室（x=24..32, z=13..25）——
  // 地毯
  for (let x = 24; x <= 30; x += 1) {
    for (let z = 15; z <= 20; z += 1) {
      const edge = x === 24 || x === 30 || z === 15 || z === 20
      set(x, 11, z, edge ? LGRAY_CARPET : WHITE_CARPET)
    }
  }
  for (let z = 16; z <= 19; z += 1) set(28, 11, z, LGRAY_CARPET)
  // 双人床：床头靠西侧原木背景墙，床尾朝东侧泳池
  set(24, 11, 16, bed('head', 'west'))
  set(25, 11, 16, bed('foot', 'west'))
  set(24, 11, 17, bed('head', 'west'))
  set(25, 11, 17, bed('foot', 'west'))
  // 床头柜与台灯
  set(24, 11, 15, OAK)
  set(24, 11, 18, OAK)
  set(24, 12, 15, END_ROD_UP)
  set(24, 12, 18, END_ROD_UP)
  // 床尾矮凳
  set(26, 11, 16, slab('bottom'))
  set(26, 11, 17, slab('bottom'))
  // 北墙矮柜与摆件
  for (let x = 26; x <= 30; x += 1) set(x, 11, 13, OAK)
  set(26, 12, 13, POTTED_FERN)
  set(28, 12, 13, 'minecraft:flower_pot')
  set(30, 12, 13, LANTERN)
  // 靠窗阅读椅（x=29..30, z=22..24）与小边桌
  set(30, 11, 23, WHITE_WOOL)
  set(29, 11, 23, LGRAY_WOOL)
  set(29, 12, 23, LGRAY_WOOL)
  for (const [x, z] of [[29, 22], [30, 22], [29, 24], [30, 24]]) set(x, 12, z, QUARTZ)
  set(31, 11, 23, 'minecraft:dark_oak_fence')
  set(31, 12, 23, darkSlab('top'))
  set(31, 13, 23, LANTERN)
  // 室内大盆栽
  set(31, 11, 25, POTTED_AZALEA)
  // 卧室与走廊吊灯
  for (const [x, y, z] of [[26, 15, 20], [29, 15, 21], [25, 15, 23], [18, 15, 24], [22, 15, 24]]) set(x, y, z, END_ROD_DOWN)
  // 走廊长条地毯
  for (let x = 15; x <= 28; x += 1) set(x, 11, 24, LGRAY_CARPET)

  // ============================================================
  // 9. Roof with wooden eaves at y = 15, deck at y = 16, parapet and skylight at y = 17
  // ============================================================
  for (let x = 13; x <= 34; x += 1) {
    for (let z = 11; z <= 27; z += 1) {
      const ring = x === 13 || x === 34 || z === 11 || z === 27
      if (ring) set(x, 15, z, OAK)
    }
  }
  for (let x = 13; x <= 34; x += 1) {
    for (let z = 11; z <= 27; z += 1) {
      const border = x === 13 || x === 34 || z === 11 || z === 27
      set(x, 16, z, border ? WHITE : LGRAY)
    }
  }
  for (let x = 13; x <= 34; x += 1) {
    for (let z = 11; z <= 27; z += 1) {
      const border = x === 13 || x === 34 || z === 11 || z === 27
      if (border) set(x, 17, z, WHITE)
    }
  }
  // 天窗：x=20..22, z=15..20
  for (let x = 20; x <= 22; x += 1) {
    for (let z = 15; z <= 20; z += 1) set(x, 16, z, GLASS)
  }
  for (let x = 19; x <= 23; x += 1) {
    for (let z = 14; z <= 21; z += 1) {
      const curb = x === 19 || x === 23 || z === 14 || z === 21
      if (curb) set(x, 17, z, WHITE)
    }
  }
  // 屋顶绿植带与两盆造型树
  for (let x = 15; x <= 20; x += 1) {
    for (let z = 12; z <= 13; z += 1) set(x, 17, z, pick(x, 17, z, [[3, MOSS], [2, GRASS]]))
  }
  for (const [x, y, z, b] of [[16, 18, 12, SHORT_GRASS], [18, 18, 13, FERN], [20, 18, 12, PINK_TULIP], [17, 18, 13, PINK_PETALS]]) {
    setIfOpen(x, y, z, b)
  }
  // 东北角造型盆栽树
  set(31, 17, 13, POTTED_AZALEA)
  for (const [x, y, z] of [[31, 18, 13], [30, 18, 13], [32, 18, 13], [31, 18, 14], [31, 19, 13]]) setIfOpen(x, y, z, LEAF_AZALEA)
  // 西南角小盆栽
  set(16, 17, 25, POTTED_AZALEA)
  for (const [x, y, z] of [[16, 18, 25], [15, 18, 25], [17, 18, 25], [16, 19, 25]]) setIfOpen(x, y, z, LEAF_AZALEA)

  // ============================================================
  // 10. Living room, kitchen, dining area and space under the stairs
  // ============================================================
  // 电视墙与原木饰面（x=7, z=14..18）
  for (let z = 14; z <= 18; z += 1) for (let y = 5; y <= 9; y += 1) set(7, y, z, DARK_OAK)
  for (let z = 15; z <= 17; z += 1) for (let y = 6; y <= 8; y += 1) set(7, y, z, BLACK)
  // 悬空矮电视柜
  for (let z = 14; z <= 18; z += 1) set(8, 5, z, DARK_OAK)
  set(8, 6, 14, POTTED_FERN)
  set(8, 6, 18, LANTERN)
  // 客厅地毯
  for (let x = 9; x <= 14; x += 1) {
    for (let z = 15; z <= 21; z += 1) {
      let b = WHITE_CARPET
      if (x === 9 || x === 14 || z === 15 || z === 21) b = LGRAY_CARPET
      else if (z === 18 && x >= 10 && x <= 13) b = LGRAY_CARPET
      set(x, 5, z, b)
    }
  }
  // L 形沙发：主位沿 z，躺位向西伸出
  for (let z = 16; z <= 20; z += 1) set(13, 5, z, WHITE_WOOL)
  for (let z = 15; z <= 21; z += 1) set(14, 5, z, QUARTZ)
  for (let z = 16; z <= 20; z += 1) set(14, 6, z, LGRAY_WOOL)
  for (const z of [15, 21]) {
    for (const x of [13, 14]) {
      set(x, 5, z, QUARTZ)
      set(x, 6, z, QUARTZ)
    }
  }
  set(13, 6, 16, YELLOW_WOOL)
  set(13, 6, 20, YELLOW_WOOL)
  for (let x = 10; x <= 12; x += 1) set(x, 5, 20, WHITE_WOOL)
  for (let x = 10; x <= 12; x += 1) {
    set(x, 5, 21, QUARTZ)
    set(x, 6, 21, LGRAY_WOOL)
  }
  set(12, 6, 20, YELLOW_WOOL)
  // 茶几
  for (const x of [10, 11]) for (const z of [16, 18]) set(x, 5, z, 'minecraft:dark_oak_fence')
  for (const x of [10, 11]) for (let z = 16; z <= 18; z += 1) set(x, 6, z, darkSlab('top'))
  set(10, 7, 17, POTTED_FERN)
  // 窗边盆栽
  set(15, 5, 21, POTTED_AZALEA)
  set(19, 5, 20, POTTED_FERN)

  // 厨房：北墙一字柜 + 西墙转角柜 + 高柜
  for (let y = 5; y <= 8; y += 1) set(7, y, 8, QUARTZ)
  for (let x = 8; x <= 14; x += 1) set(x, 5, 8, QUARTZ)
  set(9, 5, 8, BLACK)
  set(10, 5, 8, BLACK)
  set(13, 5, 8, WATER_CAULDRON_TOP)
  set(8, 6, 8, POTTED_FERN)
  // 吊柜与抽油烟机位置
  for (let y = 8; y <= 9; y += 1) {
    set(8, y, 8, WHITE)
    set(11, y, 8, WHITE)
    set(9, y, 8, SMOOTH_STONE)
    set(10, y, 8, SMOOTH_STONE)
  }
  for (let z = 9; z <= 12; z += 1) set(7, 5, z, QUARTZ)
  set(7, 6, 10, 'minecraft:flower_pot')
  // 入口地垫
  set(17, 5, 8, GRAY_CARPET)
  set(18, 5, 8, GRAY_CARPET)

  // 餐桌与 8 把橡木椅
  for (const [x, z] of [[12, 10], [15, 10], [12, 11], [15, 11]]) set(x, 5, z, 'minecraft:dark_oak_fence')
  for (let x = 12; x <= 15; x += 1) {
    for (let z = 10; z <= 11; z += 1) set(x, 6, z, darkSlab('top'))
  }
  for (let x = 12; x <= 15; x += 1) {
    set(x, 5, 9, stairs('north'))
    set(x, 5, 12, stairs('south'))
  }
  set(13, 7, 10, POTTED_FERN)
  set(14, 7, 11, 'minecraft:flower_pot')

  // ============================================================
  // 11. Roof garden above the lower floor (y = 11)
  // ============================================================
  // 白色女儿墙
  for (let z = 7; z <= 22; z += 1) set(6, 11, z, WHITE)
  for (let x = 6; x <= 13; x += 1) {
    set(x, 11, 7, WHITE)
    set(x, 11, 22, WHITE)
  }
  for (let x = 14; x <= 23; x += 1) set(x, 11, 7, WHITE)
  for (let z = 7; z <= 11; z += 1) set(23, 11, z, WHITE)
  // 绿色屋面层
  for (let x = 7; x <= 13; x += 1) {
    for (let z = 8; z <= 21; z += 1) {
      set(x, 11, z, pick(x, 11, z, [[5, MOSS], [4, GRASS], [1, GRAVEL]]))
    }
  }
  for (let x = 14; x <= 22; x += 1) {
    for (let z = 8; z <= 11; z += 1) {
      set(x, 11, z, pick(x, 11, z, [[5, MOSS], [4, GRASS], [1, GRAVEL]]))
    }
  }
  // 屋面小灌木与观赏草
  for (const [x, y, z, b] of [
    [8, 12, 20, LEAF_AZALEA], [12, 12, 19, LEAF_AZALEA], [11, 12, 9, LEAF_AZALEA],
    [17, 12, 9, LEAF_AZALEA], [21, 12, 8, LEAF_AZALEA],
    [7, 12, 12, SHORT_GRASS], [9, 12, 18, FERN], [12, 12, 13, FERN],
    [8, 12, 15, PINK_TULIP], [13, 12, 16, PINK_PETALS], [14, 12, 10, FERN],
    [19, 12, 10, SHORT_GRASS], [22, 12, 9, FERN], [20, 12, 11, PINK_TULIP],
  ]) setIfOpen(x, y, z, b)

  // ============================================================
  // 12. Terrace and front deck furniture
  // ============================================================
  // 两根细原木柱，撑住二楼挑出的外角
  for (const z of [13, 25]) for (let y = 5; y <= 9; y += 1) set(32, y, z, OAK_LOG_Y)

  // —— 带顶露台（x=24..32, z=12..26）——
  // 户外沙发：靠北，面朝南
  for (let x = 25; x <= 29; x += 1) {
    set(x, 5, 12, QUARTZ)
    set(x, 6, 12, LGRAY_WOOL)
  }
  for (const x of [26, 27, 28]) set(x, 5, 13, WHITE_WOOL)
  for (const x of [25, 29]) {
    set(x, 5, 13, QUARTZ)
    set(x, 6, 13, QUARTZ)
  }
  set(26, 6, 13, YELLOW_WOOL)
  set(28, 6, 13, YELLOW_WOOL)
  // 矮茶几
  for (const [x, z] of [[26, 15], [28, 15], [26, 16], [28, 16]]) set(x, 5, z, 'minecraft:dark_oak_fence')
  for (let x = 26; x <= 28; x += 1) for (let z = 15; z <= 16; z += 1) set(x, 6, z, darkSlab('top'))
  set(27, 7, 15, LANTERN)
  set(27, 7, 16, POTTED_FERN)
  // 两张宽躺椅，头朝西、脚朝泳池
  for (const z0 of [17, 21]) {
    for (const z of [z0, z0 + 1]) {
      set(27, 5, z, QUARTZ)
      set(27, 6, z, WHITE_WOOL)
      for (let x = 28; x <= 31; x += 1) set(x, 5, z, WHITE_WOOL)
    }
    set(28, 6, z0, YELLOW_WOOL)
  }
  // 躺椅之间的边桌与摆件
  for (const z of [19, 20]) {
    set(31, 5, z, 'minecraft:dark_oak_fence')
    set(31, 6, z, darkSlab('top'))
  }
  set(31, 7, 19, POTTED_FERN)
  set(31, 7, 20, LANTERN)
  // 露台角落盆栽
  set(24, 5, 25, POTTED_AZALEA)
  set(33, 5, 8, POTTED_AZALEA)

  // —— 正面平台（x=7..23, z=23..26）——
  // 小圆桌与两把椅子（x=21, z=25）
  set(21, 5, 25, 'minecraft:dark_oak_fence')
  set(21, 6, 25, darkSlab('top'))
  set(21, 7, 25, LANTERN)
  set(20, 5, 25, stairs('west'))
  set(22, 5, 25, stairs('east'))
  set(7, 5, 23, POTTED_AZALEA)
  set(10, 5, 25, POTTED_AZALEA)
  set(23, 5, 23, POTTED_FERN)
  set(15, 5, 26, POTTED_FERN)

  // 正面玻璃栏板 z=27（x=17..18 留出入口）
  for (let x = 8; x <= 16; x += 1) for (let y = 5; y <= 6; y += 1) set(x, y, 27, PANE)
  for (let x = 19; x <= 32; x += 1) for (let y = 5; y <= 6; y += 1) set(x, y, 27, PANE)
  for (const x of [7, 16, 20, 24, 33]) for (let y = 5; y <= 6; y += 1) set(x, y, 27, OAK_LOG_Y)

  // ============================================================
  // 13. Garden, hillside plants and trees
  // ============================================================
  const leafMix = (x, y, z) => {
    const n = hash(x, y, z) % 100
    if (n < 6) return LEAF_FLOWER
    if (n < 38) return LEAF_OAK
    return LEAF_AZALEA
  }
  const leafBall = (cx, cy, cz, r, bounds, ragged = 0.55) => {
    const ri = Math.ceil(r)
    for (let x = Math.floor(cx - ri); x <= Math.ceil(cx + ri); x += 1) {
      for (let y = Math.floor(cy - ri); y <= Math.ceil(cy + ri); y += 1) {
        for (let z = Math.floor(cz - ri); z <= Math.ceil(cz + ri); z += 1) {
          if (!inBox(x, y, z, bounds)) continue
          const d2 = (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2
          if (d2 > r * r) continue
          if (d2 > (r - 0.75) ** 2 && hash(x, y, z) % 100 < ragged * 100) continue
          setIfOpen(x, y, z, leafMix(x, y, z))
        }
      }
    }
  }
  const tree = (cx, baseY, cz, opts = {}) => {
    const trunk = opts.trunk ?? 4
    const r = opts.r ?? 2.3
    const bounds = opts.bounds
    for (let k = 0; k < trunk; k += 1) {
      const b = k === trunk - 1 && opts.bendX ? `minecraft:stripped_spruce_log[axis=y]` : SPRUCE_LOG_Y
      set(cx, baseY + k, cz, SPRUCE_LOG_Y)
    }
    const top = baseY + trunk - 1
    // 两根简单枝干
    set(cx + 1, top, cz, SPRUCE_LOG_X)
    set(cx + 2, top, cz, SPRUCE_LOG_X)
    set(cx - 1, top - 1, cz, SPRUCE_LOG_X)
    set(cx, top, cz + 1, SPRUCE_LOG_Z)
    set(cx, top, cz + 2, SPRUCE_LOG_Z)
    // 主树冠与侧树冠
    leafBall(cx, baseY + trunk - 0.1, cz, r, bounds, 0.5)
    leafBall(cx + r * 0.75, baseY + trunk - 0.7, cz + r * 0.15, r * 0.68, bounds, 0.6)
    leafBall(cx - r * 0.72, baseY + trunk - 0.5, cz - r * 0.25, r * 0.66, bounds, 0.6)
    leafBall(cx + 0.1, baseY + trunk - 0.4, cz - r * 0.68, r * 0.64, bounds, 0.6)
    leafBall(cx - r * 0.15, baseY + trunk + 0.55, cz + r * 0.2, r * 0.68, bounds, 0.55)
  }

  // 左侧花园主树（橄榄树造型）
  tree(1, 5, 14, { trunk: 4, r: 2.2, bounds: { x1: 0, x2: 5, y1: 5, y2: 13, z1: 8, z2: 20 } })
  // 左前小树
  tree(1, 5, 25, { trunk: 3, r: 1.7, bounds: { x1: 0, x2: 4, y1: 5, y2: 11, z1: 22, z2: 28 } })
  // 屋顶花园的小树
  tree(9, 12, 10, { trunk: 4, r: 2.2, bounds: { x1: 7, x2: 12, y1: 12, y2: 18, z1: 7, z2: 14 } })

  // 后山两棵树（保留在 20 格高度内）
  const leftHillTree = hMap[3][2] + 1
  tree(3, leftHillTree, 2, { trunk: 4, r: 2.4, bounds: { x1: 0, x2: 7, y1: 4, y2: 19, z1: 0, z2: 6 } })
  const rightHillTree = hMap[37][2] + 1
  tree(37, rightHillTree, 2, { trunk: 4, r: 2.2, bounds: { x1: 33, x2: 41, y1: 4, y2: 18, z1: 0, z2: 6 } })
  const midHillTree = hMap[27][1] + 1
  tree(27, midHillTree, 1, { trunk: 3, r: 1.8, bounds: { x1: 24, x2: 30, y1: 4, y2: 18, z1: 0, z2: 4 } })

  // 左侧花园：踏步石小路
  const pathCells = [
    [4, 27], [4, 26], [3, 25], [3, 24], [4, 23], [4, 22], [3, 21], [2, 20],
    [2, 19], [3, 18], [3, 17], [2, 16], [2, 15], [3, 14], [3, 13], [4, 12],
    [3, 11], [3, 10], [4, 9], [4, 8], [5, 8], [5, 7],
  ]
  for (const [x, z] of pathCells) set(x, 4, z, pick(x, 4, z, [[4, SMOOTH_STONE], [2, STONE_BRICKS]]))
  for (let z = 27; z <= 29; z += 1) set(5, 4, z, pick(5, 4, z, [[3, SMOOTH_STONE], [1, STONE_BRICKS]]))
  // 左侧花园：苔藓与花境底色
  for (let x = 0; x <= 5; x += 1) {
    for (let z = 7; z <= 29; z += 1) {
      if (pathCells.some(([px, pz]) => px === x && pz === z)) continue
      if (hash(x, 4, z) % 7 === 0) set(x, 4, z, MOSS)
      else if (hash(x, 4, z + 99) % 11 === 0) set(x, 4, z, COARSE_DIRT)
    }
  }
  // 左侧花园：灌木、花卉与观赏草
  const leftPlants = [
    [1, 5, 8, FLOWERING_AZALEA], [4, 5, 8, FERN], [0, 5, 10, AZALEA], [4, 5, 11, FERN],
    [0, 5, 13, SHORT_GRASS], [5, 5, 15, FERN], [5, 5, 17, SHORT_GRASS], [1, 5, 18, PINK_TULIP],
    [0, 5, 19, FLOWERING_AZALEA], [4, 5, 20, AZALEA], [0, 5, 22, FERN], [1, 5, 23, SHORT_GRASS],
    [4, 5, 24, FERN], [0, 5, 26, AZALEA], [2, 5, 27, PINK_PETALS], [1, 5, 28, FERN],
    [3, 5, 28, PINK_TULIP], [5, 5, 28, SHORT_GRASS], [0, 5, 29, SHORT_GRASS],
    [1, 5, 11, FERN], [3, 5, 16, PINK_PETALS], [4, 5, 19, SHORT_GRASS], [2, 5, 22, FERN],
  ]
  for (const [x, y, z, b] of leftPlants) if (isOpen(x, y, z)) set(x, y, z, b)

  // 正面花境（z=28..29）
  const frontPlants = [
    [8, 5, 28, SHORT_GRASS], [9, 5, 29, LEAF_AZALEA], [10, 5, 28, FERN], [11, 5, 29, FLOWERING_AZALEA],
    [12, 5, 28, PINK_TULIP], [13, 5, 29, SHORT_GRASS], [14, 5, 28, PINK_PETALS], [15, 5, 29, LEAF_AZALEA],
    [16, 5, 28, FERN], [19, 5, 29, SHORT_GRASS], [20, 5, 28, LEAF_AZALEA], [21, 5, 29, PINK_TULIP],
    [22, 5, 28, FERN], [23, 5, 29, FLOWERING_AZALEA], [25, 5, 28, SHORT_GRASS], [26, 5, 29, LEAF_AZALEA],
    [27, 5, 28, PINK_PETALS], [28, 5, 29, FERN], [29, 5, 28, PINK_TULIP], [30, 5, 29, LEAF_AZALEA],
    [31, 5, 28, SHORT_GRASS], [32, 5, 29, FERN], [33, 5, 28, SHORT_GRASS],
    [9, 5, 28, FERN], [13, 5, 28, SHORT_GRASS], [21, 5, 28, SHORT_GRASS], [26, 5, 28, FERN],
  ]
  for (const [x, y, z, b] of frontPlants) if (isOpen(x, y, z)) set(x, y, z, b)
  // 泳池外侧前缘的观赏草
  for (const [x, z] of [[35, 28], [39, 29], [37, 28], [40, 29]]) {
    if (isOpen(x, 5, z) && isOpen(x, 6, z)) {
      set(x, 5, z, TALL_GRASS_LOW)
      set(x, 6, z, TALL_GRASS_UP)
    }
  }
  for (const [x, y, z, b] of [[34, 5, 29, SHORT_GRASS], [36, 5, 28, LEAF_AZALEA], [38, 5, 29, FERN], [41, 5, 28, LEAF_AZALEA], [35, 5, 29, PINK_TULIP], [38, 5, 28, SHORT_GRASS]]) {
    if (isOpen(x, y, z)) set(x, y, z, b)
  }

  // 山坡植被：入口两侧与坡顶
  for (let x = 0; x <= 41; x += 1) {
    for (let z = 0; z <= 6; z += 1) {
      if (x >= 15 && x <= 19) continue
      if (x === 14 || x === 20) continue
      const h = hMap[x][z]
      const y = h + 1
      if (!isOpen(x, y, z)) continue
      const n = hash(x, y, z + 17) % 100
      if (n < 8) set(x, y, z, pick(x, y, z, [[3, SHORT_GRASS], [2, FERN], [1, PINK_TULIP]]))
      else if (n < 12) set(x, y, z, pick(x, y, z, [[2, AZALEA], [1, FLOWERING_AZALEA]]))
      else if (n < 15) set(x, y, z, LEAF_AZALEA)
      else if (n < 17) set(x, y, z, PINK_PETALS)
    }
  }
  // 入口切道石壁顶部的垂叶与灌木
  for (let z = 0; z <= 6; z += 1) {
    if (z % 2 === 0) setIfOpen(14, hMap[14][z] + 1, z, hash(14, z, 7) % 2 === 0 ? LEAF_AZALEA : LEAF_FLOWER)
    if (z % 2 === 1) setIfOpen(20, hMap[20][z] + 1, z, hash(20, z, 7) % 2 === 0 ? LEAF_AZALEA : LEAF_OAK)
  }
  // 切道边的蕨类与入口石灯
  setIfOpen(15, 5, 5, FERN)
  setIfOpen(19, 5, 1, FERN)
  setIfOpen(15, 5, 0, SHORT_GRASS)
  setIfOpen(19, 5, 6, SHORT_GRASS)

  return {
    structure,
    metadata: { name: 'hillside_villa' },
  }
}
