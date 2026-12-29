# Ground heights and foundations

A height is the integer Y of the top ground block. An empty column has height `null`.
The [recipe](recipe-api.md) below levels a site and supports a wider platform over the slope.

```js
export default function build(api) {
  const scene = api.createStructure([12, 9, 10])
  const land = api.heightmap([12, 10], (x, z) => 1 + Math.floor(x / 3))
  land.smooth().flatten({ from: [4, 3], to: [7, 6], height: 3, falloff: 1 })
  land.fill(scene, (x, y, z, top) => y === top ? 'grass_block' : 'dirt')
  const deck = api.createStructure([8, 1, 4])
  api.fill(deck, [0, 0, 0], [7, 0, 3], 'spruce_planks')
  api.placeOnTerrain(scene, deck, land, { at: [2, 3], foundation: 'cobblestone' })
  return scene
}
```

## Create or read a surface

- `api.heightmap([width, depth], sample)` calls `sample(x, z)` for each column. Omit the function for an empty map.
- `api.heightmapFrom(scene, { from, to, ignore })` takes a snapshot. The optional inclusive `[x, y, z]` corners restrict the scan without changing its coordinates.
  Air is excluded. Water, leaves and roofs count unless excluded by block ID, such as `ignore: ['water', 'oak_leaves']`.
- `map.get(x, z)` returns the height or `null` for missing and out-of-range columns.
- `map.set(x, z, y)` changes a column. A value of `null` clears the entry.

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
