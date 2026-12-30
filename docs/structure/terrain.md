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

## Read a terrain snapshot

For an [extracted site](world.md#extract-terrain-for-a-project), compare the surface with and without water.
The first query includes water. The second finds the highest remaining block in each column.

`inspect_structure`

```json
{"action":"heightmap","input":".preview/site.nbt"}
```

`inspect_structure`

```json
{"action":"heightmap","input":".preview/site.nbt","ignore":["water"]}
```

In Code Mode, `result.heightmap.heights[row][column]` gives local Y.
The same indices in `result.heightmap.blocks` give the block ID. Both values are `null` for an empty column.
Rows start at `from[2]` and increase along Z. Columns start at `from[0]` and increase along X.
Add `origin` to the local position for world coordinates. Ordinary structures have no world origin.
The scan covers only the selected volume. Plants, roofs and leaves can hide the ground.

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
