# Walking routes between levels

`api.reachability(scene, { start, targets, openDoors: false })` estimates access from one foot position to several destinations.
Each `[x, y, z]` is an integer position inside the scene. A floor at Y = 0 puts the feet at Y = 1.
Use [planar connectivity](recipe-api.md) for adjacent cells on a single horizontal plane.

```js
export default function build(api) {
  const scene = api.createStructure([6, 5, 3])
  api.fill(scene, [0, 0, 1], [4, 0, 1], 'stone')
  api.fill(scene, [3, 1, 1], [4, 1, 1], 'stone')
  const access = api.reachability(scene, {
    start: [0, 1, 1], targets: [[1, 1, 1], [4, 2, 1]]
  })
  // Both entries in access.targets have reachable set to true.
  return { structure: scene, metadata: { name: 'steps' } }
}
```

For an exported file, `inspect_structure` accepts the same positions relative to the NBT origin.

```json
{
  "action": "reachability",
  "input": "structures/steps.nbt",
  "start": [0, 1, 1],
  "targets": [[1, 1, 1], [4, 2, 1]]
}
```

For a [building on terrain](world.md#inspect-the-combined-scene), pass `site` to check routes across the building and the surrounding ground.
Use world foot positions for `start` and `targets`. The results also use world coordinates, including `nearestReachable`.
Routes stay inside the snapshot. A path outside it can be missed.

```js
const route = await tools.inspect_structure({
  input: 'structures/gate.nbt', action: 'reachability',
  site: { terrain: '.preview/site.nbt', at: [-10, 64, 8], rotation: 90 },
  start: [-12, 65, 8], targets: [[-6, 65, 8]]
})
text(route.message)
```

## Waystation merchant

Choose a place where the player can stand, such as the space in front of a counter.
The [waystation merchant](../../reference/waystation_merchant/build.mjs) stands behind a counter at Z = 4.
The customer stands at Z = 3. The porch and shop floor are at Y = 0.

From the workspace root, export the example into the bound project.

```sh
node tools/structure/run-build.mjs reference/waystation_merchant/build.mjs --out-dir "your_mods/<mod_directory_name>/structures" --name waystation_shop
```

This `inspect_structure` query checks the customer position and a spot beside the supply chest.

```json
{
  "action": "reachability",
  "input": "structures/waystation_shop.nbt",
  "start": [4, 1, 0],
  "targets": [[4, 1, 3], [3, 1, 6]],
  "openDoors": true
}
```

Both positions are reachable if the player can open the spruce door. With `openDoors: false`, the closed door blocks entry.
The counter itself occupies `[4, 1, 4]`. An `OCCUPIED` result there describes the counter, even when the customer can reach it.

## Results

- `reachableCount` counts all reachable foot positions, including the start.
- `targets` preserves input order. Each entry has `position` and `reachable`.
  A failed target includes a `reason` and the nearest reachable position by straight-line distance, if available, in `nearestReachable`.
- `OCCUPIED`, `INSUFFICIENT_HEADROOM` and `NO_SUPPORT` describe local obstructions. A `START_` prefix refers to the origin.
  `NO_ROUTE` means the search found no connection to a valid destination.
- `limitations` lists unsupported blocks encountered during the search. Some may be beside a route.

## Scope

The search checks space for feet and head. It moves between side neighbors with up to one block of height difference.
It approximates stairs, slabs and ladders. Open doors and gates allow passage. Set `openDoors` to `true` to allow opening wooden doors and fence gates.
Missing cells and space above the structure count as air. The search stays inside the structure.

The estimate excludes swimming, jumps across gaps, redstone changes and precise collision shapes.
The estimate treats snow layers (`minecraft:snow`), beds and trapdoors as barriers. These blocks can appear in `limitations` beside a reachable path.
Unsupported blocks such as fluids and custom blocks act as barriers. Other unrecognized vanilla shapes can count as full blocks.
Only a game session can confirm actual movement.
