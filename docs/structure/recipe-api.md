# Minecraft Builder Recipe API

Adapted from `minecraft-builder-skill` 0.1.0 for Minecraft Java Edition 1.21.1.

The local builder runs an ESM recipe with a default function or a named `build` function.
For example, save this script as `your_mods/<mod_directory_name>/build.mjs`.

```js
export default function build(api) {
  const structure = api.createStructure([16, 8, 16])
  api.fill(structure, [0, 0, 0], [15, 0, 15], 'minecraft:stone')
  return { structure, metadata: { name: 'example' } }
}
```

```sh
node tools/structure/run-build.mjs "your_mods/<mod_directory_name>/build.mjs" --out-dir "your_mods/<mod_directory_name>/structures"
```

The output includes `structures/example.nbt` and `structures/summary.json` in the same project.

## Recipe Return Value

Supported return values:

- `Structure`
- `{ structure, metadata?, entities?, terrain? }`

For a [simulated site](terrain.md#simulated-sites), return `{ structure, terrain: { origin: [x, y, z] } }` from the terrain recipe.
The builder marks this NBT as a preview snapshot and includes `terrain` in the summary.
Omit `terrain` from the building recipe to export a normal template.

Supported `metadata` fields:

- `name?: string`
  - Used for the output filename unless `--name` is provided.
  - Automatic names use lowercase ASCII letters, digits and hyphens. For example, `waystation_shop` becomes `waystation-shop.nbt`.

Unsupported:

- Returning multiple structures.
- Returning raw NBT instead of a Lodestone `Structure`.
- Returning async iterables or streaming build output.

## CLI Options

Usage:

```bash
node tools/structure/run-build.mjs <recipe.mjs> [--out-dir <dir>] [--name <name>] [--data-version <number>] [--compression gzip|zlib|none] [--no-block-state-updates] [--json]
```

Supported options:

- `<recipe.mjs>`
  - Required path to an ESM recipe.
- `--out-dir <dir>` or `--out-dir=<dir>`
  - Output directory.
  - Defaults to `minecraft-builds/<name>` under the recipe directory.
- `--name <name>` or `--name=<name>`
  - Overrides the base name. The builder adds `.nbt` and converts letters to lowercase ASCII.
  - An explicit `--name` preserves underscores. Other separators become hyphens.
  - For example, `--name waystation_shop` writes `waystation_shop.nbt`. See the [merchant example](reachability.md#waystation-merchant).
- `--data-version <number>` or `--data-version=<number>`
  - Positive integer.
  - Defaults to `3955` for Minecraft Java Edition 1.21.1.
- `--compression gzip|zlib|none` or `--compression=<mode>`
  - Default: `gzip`.
- `--no-block-state-updates`
  - Disables Lodestone `updateBlockStates()` before export.
- `--json`
  - Prints JSON summary.
- `-h`, `--help`
  - Prints usage.

No other CLI options are read.

## `api`

Fields exposed to recipes:

- `api.lodestone`
- `api.Structure`
- `api.BlockState`
- `api.NbtByte`
- `api.NbtCompound`
- `api.NbtDouble`
- `api.NbtFloat`
- `api.NbtInt`
- `api.NbtList`
- `api.NbtLong`
- `api.NbtShort`
- `api.NbtString`
- `api.createStructure`
- [`api.readEntities(root)`](#template-entities) — Keep the original entity records when editing a template.
- `api.normalizeBlock`
- `api.setBlock`
- `api.fill`
- `api.hollowBox`
- `api.line`
- `api.sphere`
- `api.cylinder`
- `api.pick`
- `api.forRing`
- `api.forDisk`
- `api.curve`
- `api.randomAt`
- `api.outline` — Edge cells on one horizontal plane (`[x, z]`).
- `api.connectivity` — Side-connected groups on one horizontal plane (`[x, z]`).
- [`api.place`, `api.bounds`](composition.md) — Copy a part at a local origin and translate positions with `placement.toWorld`.
- [`api.heightmap`, `api.heightmapFrom`, `api.placeOnTerrain`](terrain.md) — Shape ground, read heights and fill foundations.
- [`api.projectStart`](terrain.md#project-a-starting-piece) — Estimate the world position of a rigid starting piece from the ground at its center.
- [`api.reachability`](reachability.md) — Estimate walking routes between foot positions, including changes of level.
- `api.createBlockNbt`

See [structure and block states](structure.md) for the Lodestone API. `inspect_game_data` with `block_states` lists vanilla block properties, allowed values and defaults by ID.

## Tuples and Bounds

Block positions and structure sizes use three-number arrays:

- `[x, y, z]`

Behavior:

- Values are converted with `Number`.
- Values must be finite.
- Values are truncated with `Math.trunc`.
- Block positions must be inside the structure.

Unsupported:

- Two-number tuples.
- Four-number tuples.
- Non-finite values.
- Placing blocks outside the structure.

## Blocks

`block` parameters accept:

- `string`
  - Block id: `minecraft:stone`
  - Block-state string: `minecraft:oak_stairs[facing=east,half=bottom,shape=straight]`
- `BlockState`
- object with `name` or `id`
  - `{ name: 'minecraft:stone' }`
  - `{ id: 'minecraft:stone', properties: { ... } }`

Property behavior:

- Explicit `properties` arguments override parsed string/object properties.
- Properties must be string-valued maps.

Unsupported:

- Automatic validation that a block id exists.
- Automatic validation that properties are valid for a block id.
- Non-string property values.

## `createStructure(size)`

Creates a Lodestone `Structure`.

Supported fields:

- `size: [number, number, number]`
  - Must contain positive finite numbers.
  - Values are truncated.

Return value:

- `Structure`

## `normalizeBlock(block, properties?)`

Normalizes a block input.

Supported fields:

- `block: string | BlockState | { name?: string, id?: string, properties?: Record<string, string> }`
- `properties?: Record<string, string>`

Return value:

```js
{
  name: string,
  properties: Record<string, string> | undefined
}
```

Unsupported:

- Objects without `name` or `id`.
- Plain numbers, booleans, arrays, or null.

## `setBlock(structure, pos, block, properties?, nbt?)`

Places or replaces one block.

Supported fields:

- `structure: Structure`
- `pos: [number, number, number]`
- `block: string | BlockState | object`
- `properties?: Record<string, string>`
- `nbt?: NbtCompound`

Return value:

- `structure`

Validation:

- Fails if `pos` is outside the structure.

## `fill(structure, from, to, block, properties?, nbt?)`

Fills every block in an axis-aligned inclusive box.

Supported fields:

- `from: [number, number, number]`
- `to: [number, number, number]`
- `block`
- `properties?`
- `nbt?`

Behavior:

- Inclusive of both endpoints.
- Automatically uses min/max per axis.
- Calls `setBlock` for each position.

Unsupported:

- Hollow fill. Use `hollowBox`.
- Non-axis-aligned fill.

## `hollowBox(structure, from, to, block, properties?, nbt?)`

Fills only the surface of an axis-aligned inclusive box.

Behavior:

- A position is on the surface if any coordinate equals the min or max for its axis.
- Calls `setBlock` for each surface position.

Unsupported:

- Different blocks for edges/corners/faces.
- Interior fill.

## `line(structure, from, to, block, properties?, nbt?)`

Draws a straight voxel line.

Behavior:

- Number of steps is the largest absolute axis delta.
- Uses linear interpolation and `Math.round`.
- Deduplicates repeated rounded positions.

Unsupported:

- Curves.
- Anti-aliased or weighted lines.
- Bresenham-specific guarantees.

## `sphere(structure, center, radius, block, options?)`

Places a voxel sphere.

Supported fields:

- `center: [number, number, number]`
- `radius: number`
  - Must be positive and finite.
- `block`
- `options.filled?: boolean`
  - Default: `true`.
- `options.properties?: Record<string, string>`
- `options.nbt?: NbtCompound`

Behavior:

- Includes positions with squared distance `<= radius * radius`.
- Hollow spheres use an inner radius of `radius - 1`.

No other option fields are read.

## `cylinder(structure, center, radius, yRange, block, options?)`

Places a vertical voxel cylinder.

Supported fields:

- `center: [number, number, number]`
- `radius: number`
  - Must be positive and finite.
- `yRange: [number, number] | number`
  - Array form means `[minY, maxY]`.
  - Number form means `[centerY, number]`.
- `block`
- `options.filled?: boolean`
  - Default: `true`.
- `options.properties?: Record<string, string>`
- `options.nbt?: NbtCompound`

Behavior:

- Includes positions with horizontal squared distance `<= radius * radius`.
- Hollow cylinders use an inner radius of `radius - 1`.
- Inclusive of both min and max Y.

No other option fields are read.

## `randomAt(x, y, z)`

The same rounded block coordinates always give the same number from 0 inclusive to 1 exclusive.
Use it for variation in spacing, height or density. This is the same sample that `pick` uses.

```js
const height = 2 + Math.floor(api.randomAt(x, y, z) * 3)
```

## `pick(x, y, z, entries)`

Choose a value from `[[weight, value], ...]` by block coordinate.
Weights can be fractional. Use finite, nonnegative weights with a positive total.
The same rounded coordinates and entries give the same result regardless of visit order.
The function returns the selected value unchanged, including any block properties.

```js
const paving = [[5, "stone"], [2, "andesite"], [1, "gravel"]]
const block = api.pick(x, y, z, paving)
api.setBlock(structure, [x, y, z], block)
```

## `forRing(center, { innerRadius, outerRadius }, visit)` and `forDisk(center, radius, visit)`

Each function visits integer positions in the horizontal plane. The center `[x, z]` and radii can be fractional.
For a ring, use `0 <= innerRadius < outerRadius`. The ring includes the outer edge and excludes the inner edge.
A disk includes all positions within its radius, including the boundary. Its radius can be zero.

The callback receives `{ x, z, distance, angle }` once per position.
Distance is in blocks from the center. The angle is in radians from positive X toward positive Z.
The callback controls height, materials and gaps. These functions place no blocks on their own.

```js
api.forDisk([8, 8], 6, ({ x, z }) => {
  api.setBlock(structure, [x, 0, z], "stone")
})
api.forRing([8, 8], { innerRadius: 4.5, outerRadius: 6 }, ({ x, z }) => {
  if (x === 8 && z > 8) return
  api.setBlock(structure, [x, 1, z], "stone_bricks")
})
```

## `outline(cells)` and `connectivity(cells)`

Both functions use integer `[x, z]` pairs on one horizontal plane. They ignore duplicate positions and leave the structure unchanged.

`api.outline` returns the edge cells of a filled area, including edges around holes.
A cell belongs to the edge if any of its eight surrounding positions lies outside the area.
This keeps inside corners on stepped edges. The result is a set of positions in an array, without a traversal order.

`api.connectivity` counts only shared sides. Diagonal contact leaves cells disconnected.
It returns `components` (the number of groups), `groups` (arrays of positions), `endpoints` (one neighbor) and `isolated` (no neighbors).
It checks positions only. One group alone cannot establish a closed loop, material connections or player access.

```js
const area = []
api.forDisk([8, 8], 5.5, ({ x, z }) => area.push([x, z]))
const edge = api.outline(area)
const { components, endpoints, isolated } = api.connectivity(edge)
for (const [x, z] of edge) api.setBlock(structure, [x, 1, z], "stone_bricks")
```

## `curve(points)`

Pass at least two `[x, z]` points in order. Coordinates can be fractional.
Two points give a straight segment. More points give a Catmull-Rom curve through the points.
Create the path once and reuse `path.distance(x, z)` to measure the shortest horizontal distance in blocks.
The distance uses 16 straight segments per curved span and stops at the path endpoints.

```js
const path = api.curve([[1, 2], [5, 7.5], [12, 9]])
const distance = path.distance(x, z)
if (distance <= 1.5) api.setBlock(structure, [x, y, z], "gravel")
```

## Template entities

Return an optional `entities` list alongside the structure. Each new entry needs an entity ID and a local position.
This recipe puts a cow on a stone platform.

```js
export function build(api) {
  const structure = api.createStructure([5, 4, 5])
  api.fill(structure, [0, 0, 0], [4, 0, 4], "minecraft:stone")
  const entities = [{
    id: "minecraft:cow",
    pos: [2.5, 1, 2.5],
    rotation: [90, 0],
    nbt: { PersistenceRequired: true }
  }]
  return { structure, entities }
}
```

- `pos` uses local coordinates in blocks. For a mob, place its feet in open space above the floor.
- The writer stores fractional coordinates in `pos` and rounds each coordinate down for `blockPos`.
- Optional `rotation` gives yaw and pitch in degrees. Optional `nbt` accepts a plain object or an `NbtCompound`.
- `PersistenceRequired` can prevent ordinary despawning. It does not control later spawn attempts.
- The build summary reports `entityCount`. See [template inspection](vanilla.md#template-entities) for individual records.

The writer stores `id` as a string and `pos` as a list of doubles. It derives the integer list `blockPos` from `pos`.
If you supply `rotation`, the writer stores `Rotation` as a list of floats.
The fields in `nbt` use the [same conversions as block data](#createblocknbtobject).
Booleans become bytes, integer numbers become ints and other numbers become doubles.
Use an explicit tag such as `new api.NbtFloat(0)` when a field requires a float.
The [waystation merchant](../../reference/waystation_merchant/build.mjs) shows a named villager with a fixed offer.

Lodestone's `Structure` holds the blocks. To retain existing entities, read them from the same NBT root.
This example expects an original template with a single palette beside the recipe.

```js
import { readFileSync } from "node:fs"

export function build(api) {
  const bytes = readFileSync(new URL("./original.nbt", import.meta.url))
  const { root } = api.lodestone.NbtFile.read(bytes)
  const structure = api.Structure.fromNbt(root)
  const entities = api.readEntities(root)
  return { structure, entities }
}
```

The returned list contains the original typed records. You can append new entries to it.
If you move a part inside the template, adjust its entity positions and orientations separately.

## `createBlockNbt(object)`

Creates an `NbtCompound` from a plain object.

| JavaScript value | NBT tag |
|---|---|
| `NbtTag` instance | Original tag |
| `string` | `NbtString` |
| `boolean` | `NbtByte` with value `1` or `0` |
| Integer `number` | `NbtInt` |
| Non-integer `number` | `NbtDouble` |
| Array | `NbtList` after converting each entry |
| Plain object | Nested `NbtCompound` |

Unsupported:

- `null`
- `undefined`
- `bigint`
- functions
- symbols
- mixed-type `NbtList` values that violate NBT list homogeneity

Example:

```js
const chestNbt = api.createBlockNbt({
  id: 'minecraft:chest',
  CustomName: '{"text":"Supplies"}',
})
api.setBlock(structure, [1, 1, 1], 'minecraft:chest', { facing: 'north' }, chestNbt)
```

## Export Behavior

Before writing the `.nbt`, the runner:

1. Clones the recipe structure when block-state updates are enabled.
2. Calls `updateBlockStates()` on the clone.
3. Writes vanilla structure NBT with the selected data version and compression.
4. Reads the bytes back through Lodestone.
5. Fails if round-trip size or block count changes.

Supported summary fields:

- `name`
- `dataVersion`
- `compression`
- `updateBlockStates`
- `blockStateUpdates.updatedBlocks`
- `nbtPath`
- `summaryPath`
- `size`
- `blockCount`
- `paletteCount`
- `recipePath`
