# Local worlds and site previews

## Find a world

`inspect_world`

```json
{"action":"list"}
```

The tool checks `saves/` in the recorded instance and launcher root.
The ID includes the source and the directory name. Two worlds can share a display name.
Position data comes from `level.dat`. A running game can have more recent changes in memory.

## Read a selection

`inspect_world`

```json
{"action":"preview","world":"instance/Valley","from":[-16,56,4],"to":[31,83,51]}
```

Both corners are inclusive world block coordinates. This example selects 48 by 28 by 48 blocks.
The default dimension is the overworld. The other vanilla dimensions are `the_nether` and `the_end`.
The reader supports Java Edition 1.21.1 with DataVersion 3955.
It reads completed terrain chunks in Anvil regions. External chunks and LZ4 compression are unsupported.
If chunks are unavailable, the result identifies the gaps. Counts cover readable chunks only.
The tool omits the image and snapshot for an incomplete selection.
A chunk at X index -1 covers X coordinates -16 through -1.

`region` returns counts without an image. In Code Mode, use `text(result.message)` and, when present, `image(result.image)`.

## Extract terrain for a project

`inspect_world`

```json
{"action":"extract","world":"instance/Valley","from":[-16,56,4],"to":[31,83,51],"out":".preview/site.nbt"}
```

The NBT stores non-air blocks and properties. It also stores the world origin and block entity positions.
It omits container contents, entity data and sign text. A snapshot cannot restore a save.
Use `inspect_structure` on this file for [heightmaps](terrain.md#read-a-terrain-snapshot), local slices or block queries.
See the [Code Mode examples](terrain.md#code-mode-examples) for surface comparisons, block ranges and vertical slices.
The world position equals the snapshot origin plus the local position.
For this selection, local [6, 8, 4] corresponds to world [-10, 64, 8].

## Compare a site

`preview_structure`

```json
{"input":"structures/gate.nbt","terrain":".preview/site.nbt","at":[-10,64,8],"rotation":90}
```

The building stays in its own NBT. The terrain input is the snapshot from `extract`.
The position marks the lowest X, Y and Z corner after rotation, including empty margins.
Rotation turns the building clockwise around the vertical axis. The preview rotates common directional block properties.
Custom blocks and special orientation rules can differ in the game.
Camera and target use local coordinates in the terrain snapshot.
By default, `preview_structure` frames the placed building. Set `view` to `"overview"` to see the full site without a custom camera.
The preview tries to avoid nearby trees and terrain. It can move a blocked camera and report the new position.
An enclosed site may still hide the building.

Set `out` to save a PNG while you inspect it. A later call with the same scene, camera and lighting can reuse the image.
The session keeps up to eight recent renders in memory. Changing the destination alone does not change the image.
The headless browser serves multiple previews in separate tabs. It closes after 45 seconds of inactivity or when the reply or session ends.

`render_structure_card`

```json
{"input":"structures/gate.nbt","terrain":".preview/site.nbt","at":[-10,64,8],"rotation":90,"name":"Garden gate"}
```

The card can show the original terrain and the proposed placement from the same angle.
The player can drag in whole blocks, change height, rotate or enter coordinates.
Saving records `siteX`, `siteY`, `siteZ` and `siteRotation` in the page feedback.
These controls change neither NBT file nor the world.

## Inspect the combined scene

Use the building as `input`. Put `terrain`, `at` and optional `rotation` inside `site` for `inspect_structure`.
All five actions use world coordinates in this mode. The snapshot sets the bounds. The result reports its `origin` and the number of building blocks `outside`.
For a slice, the top-level `at` selects the plane. The array in `site.at` positions the building.

```js
const input = 'structures/gate.nbt'
const site = { terrain: '.preview/site.nbt', at: [-10, 64, 8], rotation: 90 }
const section = await tools.inspect_structure({ input, site, action: 'slice', axis: 'z', at: 8 })
text(section.message)
```

## Direct changes

In Code Mode, `preview_structure` takes the same placement fields at the top level.
Use `stats` for counts and `changes` for individual changes. This example shows changes on one row.

```js
const result = await tools.preview_structure({
  input: 'structures/gate.nbt', terrain: '.preview/site.nbt', at: [-10, 64, 8], rotation: 90
})
text(result.message)
if (result.image) image(result.image)
if (result.changes) text(result.changes.filter(({ pos }) => pos[2] === 8))
```

Each entry has a world `pos` and block state strings `before` and `after`, including directional properties.
The list includes fills and clears. It omits unchanged states and positions outside the snapshot.

- Replaced blocks include non-air blocks cleared by explicit air. Missing template cells and `structure_void` leave the terrain intact.
- Filled cells were air. The block entity count includes writes at known block entity positions.
- Blocks outside the selection have unknown effects. The image clips them at the selection boundary.
- Counts compare stored states. The preview does not simulate fluid flow, neighbor updates or drops.

## Import into a world copy

`import_structure` reads the terrain, building, world, dimension and saved placement from the site card.
A card without saved adjustments uses its displayed starting position and rotation.
The original NBT files are not needed for this operation.

```json
{"card":".preview/<site_card>.modpage.html"}
```

The source must be a closed local Java Edition 1.21.1 world with ordinary files.
The destination is a new directory under the selected instance's `saves/`.
Allow space for a full world copy and the temporary client files.
The original world stays unchanged. An existing destination gets a separate numbered copy.

The prepared NeoForge client opens only the temporary copy, without the player's extra mods.
Use a vanilla dimension and a single block palette with vanilla blocks. Template entities are unsupported.
A history of other mods can indicate missing content. Worlds that depend on these mods can lose data in the copy.

The importer compares affected positions with the terrain snapshot before placement.
Changes to blocks, block entity presence or available chunks can require a new preview.
The snapshot cannot detect changes inside containers. Placement can replace their contents.
Minecraft saves the copy before player login. The importer checks block types, player data and game rules after shutdown.
Neighbour updates can change block states. The report lists the number of differences and the first affected position.
A successful import does not verify walking routes or other gameplay.

If import fails, check the reported cause. Close an open save or update a stale preview before retrying.
Only a verified copy appears in the instance. To return to the original, open its previous name.

See the [placement guide](placement.md) for manual placement.
