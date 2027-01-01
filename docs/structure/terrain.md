# Ground heights and foundations

A height is the integer Y of the top ground block. An empty column has height `null`.
Any terrain algorithm can supply the heights. The [recipe](recipe-api.md) below uses distance from the center to shape a hill.
The map tracks ground heights while the recipe chooses materials. A deck extends over the slope on stone supports.

```js
export default function build(api) {
  const scene = api.createStructure([13, 9, 13])
  const land = api.heightmap([13, 13], (x, z) => {
    const radius = Math.hypot(x - 6, z - 6)
    return radius > 6 ? null : 5 - Math.floor(radius / 1.5)
  })
  land.smooth().flatten({ from: [4, 4], to: [8, 8], height: 4, falloff: 1 })
  const ridge = land.get(3, 6)
  land.set(3, 6, ridge + 1)
  land.fill(scene, (x, y, z, top) => y === top ? 'grass_block' : 'dirt')

  const deck = api.createStructure([6, 1, 3])
  api.fill(deck, [0, 0, 0], [5, 0, 2], 'spruce_planks')
  api.placeOnTerrain(scene, deck, land, { at: [6, 5], foundation: 'cobblestone' })
  return scene
}
```

## Create or read a surface

Use integer column coordinates. If a custom loop already computes heights, create an empty map and call `map.set(x, z, top)` inside that loop.
Later passes can use `map.get(x, z)` for planting or decoration. Keep terrain types in a separate table if needed.
Only `map.fill` writes the surface to the scene. A change to the map alone leaves existing blocks intact.

- `api.heightmap([width, depth], sample)` calls `sample(x, z)` for each column. Omit the function for an empty map.
- `api.heightmapFrom(scene, { from, to, ignore })` takes a snapshot. The optional inclusive `[x, y, z]` corners restrict the scan without changing its coordinates.
  Air is excluded. Water, leaves and roofs count unless excluded by block ID, such as `ignore: ['water', 'oak_leaves']`.
- `map.get(x, z)` returns the height or `null` for missing and out-of-range columns.
- `map.set(x, z, y)` changes a column. A value of `null` clears the entry.

## Simulated sites

The [slope recipe](../../reference/structure/waystation/slope.mjs) builds a grass slope without a world save.
It fills a heightmap and returns `{ structure, terrain: { origin } }`. The origin is the world position of local block `[0, 0, 0]`.
Use a separate snapshot so that the terrain stays out of the building template.
The snapshot has the world label `preview`. A site card with this label cannot import into a save.

The [merchant shop](../../reference/waystation_merchant/build.mjs) uses the same dimensions and starting height as the waystation.
Replace `<mod_directory_name>` with the bound project directory.

```sh
node tools/structure/run-build.mjs reference/waystation_merchant/build.mjs --out-dir "your_mods/<mod_directory_name>/.preview/shop" --name shop
node tools/structure/run-build.mjs reference/structure/waystation/slope.mjs --out-dir "your_mods/<mod_directory_name>/.preview/site" --name slope
```

The second command prints the estimated corner and rotation. Use both with the same snapshot in Code Mode.

```js
const input = '.preview/shop/shop.nbt'
const site = { terrain: '.preview/site/slope.nbt', at: [-4, 64, -4], rotation: 270 }
const view = await tools.preview_structure({ input, ...site })
text(view.message)
if (view.image) image(view.image)
const route = await tools.inspect_structure({
  input, site, action: 'reachability', openDoors: true,
  start: [-5, 64, 0], targets: [[-1, 65, 0]]
})
text(route.message)
```

The start is on the slope outside the west entrance. The target is the customer position.
For other rotations, update the world positions of the entrance and target.
Compare the step height at the door with the [route estimate](reachability.md). The search can find a detour.

### Project a starting piece

`api.projectStart(map, size, { at, origin, rotation, startHeight })` returns the world corner `[x, y, z]` for a placement preview.
It leaves the building and map unchanged.

- `map` is a local heightmap. `size` is the original template size `[width, height, depth]` before rotation.
- Input `at` is the minimum world `[x, z]` of the rotated footprint. The output adds the estimated Y.
- `origin` is the snapshot origin. It defaults to `[0, 0, 0]`. Clockwise `rotation` defaults to 0 and accepts 0, 90, 180 or 270 degrees.
- `startHeight` is the integer offset from `start_height.absolute`. It defaults to 0.

```js
const origin = [-12, 56, -12]
const ground = api.heightmap([25, 25], x => 8 + Math.round((x + origin[0]) / 4))
const at = api.projectStart(ground, [9, 10, 9], {
  origin, at: [-4, -4], rotation: 270, startHeight: 0
})
// The center ground block is at world Y 64. The result is [-4, 64, -4].
```

This estimate covers a single rigid starting `minecraft:single_pool_element` with surface projection and no named start connector.
For each horizontal axis, average the inclusive world bounds and truncate toward zero. A missing center height prevents projection.
The first free Y is one above the center surface. Minecraft Java Edition 1.21.1 adds the starting offset and subtracts the element's ground level delta of one.
The result is `origin[1] + local ground Y + startHeight`. A deeper foundation can require a negative offset.

Use the surface that matches the intended heightmap. A simulated site cannot predict terrain adaptation, processors or actual world generation.
For a building on the highest ground under its footprint, see `api.placeOnTerrain` below.

## Read a terrain snapshot

For an [extracted site](world.md#extract-terrain-for-a-project), `result.heightmap.heights[row][column]` gives local Y.
The same indices in `result.heightmap.blocks` give the block ID. Both values are `null` for an empty column.
The top-down material map uses one symbol per block ID. A dot marks an empty column.
`result.grid.legend` and `result.heightmap.blocks` use full IDs such as `minecraft:gravel`.
The map shows the surface after the same `ignore` filter. Unlike a slice, it groups different states of one block under one symbol.
The grid supports up to 200 rows, 200 columns and 62 distinct IDs. Larger selections still return both arrays.
Rows start at `from[2]` and increase along Z. Columns start at `from[0]` and increase along X.
Add `origin` to the local position for world coordinates. Ordinary structures have no world origin.
The scan covers only the selected volume. Plants, roofs and leaves can hide the ground.

### Read a building on terrain

With [`site`](world.md#inspect-the-combined-scene), the heightmap includes the rotated building.
The corners, grid offsets and heights already use world coordinates. Add no offset.
An empty column still has height `null`. Refresh stored results after moving the building.

```js
const site = { terrain: '.preview/site.nbt', at: [-10, 64, 8], rotation: 90 }
const result = await tools.inspect_structure({
  input: 'structures/gate.nbt', site, action: 'heightmap',
  from: [-11, 56, 8], to: [-8, 83, 8]
})
text(result.heightmap.heights[0])
```

### Code Mode examples

Replace `.preview/site.nbt` with the snapshot path. Each example is independent except for the two calls that share stored maps.

**Read the surface map.** The first symbol represents the local column at `firstColumn` and `firstRow`.
Use the same row and column indices in `result.heightmap.heights` for local Y.

```js
const result = await tools.inspect_structure({ input: '.preview/site.nbt', action: 'heightmap' })
const grid = result.grid
if (grid) {
  text({ x: grid.firstColumn, z: grid.firstRow, legend: grid.legend })
  text(grid.rows.join('\n'))
} else text(result.message)
```

**Read adjacent blocks.** One `query` reads the whole region between two inclusive local corners.
Use `pos` for a single block. This example checks a row at a fixed height, including blocks below the surface.

```js
const { runs, shown, count } = await tools.inspect_structure({
  input: '.preview/site.nbt', action: 'query', from: [0, 0, 0], to: [7, 0, 0]
})
text({ runs, shown, count })
```

**Compare surfaces.** Read both maps once and reuse their arrays. This example prints the middle row in world coordinates.
The second map ignores water. A difference in height alone does not prove that every intervening block contains water.

```js
const input = '.preview/site.nbt'
const read = async ignore =>
  (await tools.inspect_structure({ input, action: 'heightmap', ignore })).heightmap
const top = await read([])
const base = await read(['water'])
const [ox, oy, oz] = top.origin
const row = Math.floor(top.heights.length / 2)
const worldY = y => y === null ? null : oy + y
const columns = top.heights[row].map((y, i) => ({
  x: ox + top.from[0] + i,
  surface: worldY(y),
  surfaceBlock: top.blocks[row][i],
  ground: worldY(base.heights[row][i]),
  groundBlock: base.blocks[row][i]
}))
text({ z: oz + top.from[2] + row, columns })
```

**Reuse maps across calls.** Local variables last for one Code Mode call.
For several questions about a small site, store each map when you first read it.
Use this call instead of fetching the same maps again.

```js
const input = '.preview/site.nbt'
for (const [key, ignore] of [['siteSurface', []], ['siteGround', ['water']]]) {
  const { heightmap } = await tools.inspect_structure({ input, action: 'heightmap', ignore })
  store(key, heightmap)
  text({ key, origin: heightmap.origin, from: heightmap.from, to: heightmap.to })
}
```

In a later call, read the stored maps without calling the tool again.
This example compares both surfaces along the middle row.

```js
const top = load('siteSurface')
const base = load('siteGround')
const row = Math.floor(top.heights.length / 2)
text({ z: top.origin[2] + top.from[2] + row,
  surface: top.heights[row], ground: base.heights[row] })
```

The row contains local heights. Add `top.origin[1]` to each nonempty height for world Y.
Refresh both maps after replacing the snapshot or changing the selection or filters.
Only successful calls save values. Each key holds up to 262,144 JSON characters. All keys together hold up to 1,048,576.
For large selections, store only the rows you need. Use `image(result.image)` to show a preview instead of storing image data.

**Find blocks and water layers.** Each `query` matches one exact block ID.
Each run groups adjacent blocks with the same state in one column.
For water, `run.from[1]` and `run.to[1]` give the lowest and highest local Y of that run.
The number of blocks in the run is `run.to[1] - run.from[1] + 1`.

```js
const input = '.preview/site.nbt'
for (const block of ['lantern', 'water']) {
  const { runs, shown, count } = await tools.inspect_structure({
    input, action: 'query', block, limit: 200
  })
  text({ block, shown, count, incomplete: shown < count, sample: runs.slice(0, 5) })
}
```

The sample prints up to five runs. The tool limits runs, but `shown` and `count` measure individual blocks.
If `shown < count`, divide the selection into smaller regions with inclusive local corners `from` and `to`.

**Read a vertical slice.** Set `at` to the local Z of the section.
The grid shows the highest row first. Its legend maps each symbol to a block state.

```js
const result = await tools.inspect_structure({
  input: '.preview/site.nbt', action: 'slice', axis: 'z', at: 0
})
if (result.grid) text(result.grid)
else text(result.message)
```

For a large section or many distinct states, a smaller region can restore the grid.

### Read a surface in a recipe

This recipe helper reads the snapshot next to a project script in the mod directory.
Pass local X and Z to the helper. Use the result to position a part in a separate structure.

```js
import { readFileSync } from 'node:fs'

function readSurface(api) {
  const bytes = readFileSync(new URL('./.preview/site.nbt', import.meta.url))
  const { root } = api.lodestone.NbtFile.read(bytes)
  const { origin } = JSON.parse(root.getString('pi_site'))
  const scene = api.Structure.fromNbt(root)
  const map = api.heightmapFrom(scene, { ignore: ['water'] })
  return (x, z) => {
    const y = map.get(x, z)
    if (y === null) return null
    const block = scene.getBlock([x, y, z]).state.getName().toString()
    return { block, world: [x + origin[0], y + origin[1], z + origin[2]] }
  }
}

// Inside build(api), reuse the surface for all columns.
// const surface = readSurface(api)
// const ground = surface(6, 4)
```

## Shape the surface

- `map.smooth({ radius: 1, iterations: 1 })` averages a square neighborhood and rounds each height. These are the defaults.
- `map.flatten({ from, to, height, falloff: 0 })` levels the inclusive rectangle between two `[x, z]` corners.
  Omit `height` for the rounded mean. A positive `falloff` blends surrounding columns toward the chosen height over that distance.
- `set`, `smooth` and `flatten` return the same map. Both shaping operations preserve empty columns.
- `map.fill(scene, block, { fromY: 0 })` writes from `fromY` through each top block and returns the scene.
  A function `block(x, y, z, top)` can return `null` to skip a cell. Filling leaves existing blocks above the new surface untouched.

## Place a part

`api.placeOnTerrain(scene, part, map, { at, height, footprint, foundation })` returns a [placement](composition.md).
The required `at: [x, z]` sets the part's horizontal origin.
The lowest non-air layer sits one block above the highest sampled ground. Optional `height` sets the ground level directly.

The default footprint includes each column with a non-air block, including overhangs.
Supply local pairs such as `footprint: [[0, 0], [3, 0]]` for selected supports.
An optional `foundation` block fills gaps from the existing surface up to the chosen ground level.
Empty columns receive no foundation. Supply `height` when the footprint has no ground.
Placement leaves the heightmap unchanged.

[Celestial Forge](../../reference/structure/celestial-forge.mjs) records the plaza surface while it places blocks. Towers and lantern posts use that map for their base heights.
