# Vanilla structures and natural generation

## Find building references

`find_game_asset` reads the installed Java Edition 1.21.1 client. A template can be a single room, a roof, a ship or a complete building.
A template preview shows stored blocks. It does not assemble jigsaw pieces or simulate terrain, processors or entities.
Compare templates with a similar shape or purpose. Their proportions, entrances and material choices can guide an original design.
For a hidden floor plan, use a [cutaway preview](structure.md#preview-interiors) of an extracted template.

```js
const result = await tools.find_game_asset({
  action: "search_structure", queries: ["outpost", "shipwreck", "desert village"]
})
text(result.message)
if (result.image) image(result.image)
```

One search term goes in `query`. Multiple terms share the numbered image.
Search by a template key, an English name, a Chinese keyword or an entity ID.
Search names include aliases where the game has no translation.
The default preview shows up to four parts. Set `limit` to show up to 12, or use `preview: false` for up to 20 text results.
Text search includes templates that contain only markers or air. A preview can follow a marker's pool to a visible part.
Each item in `result.items` includes the template key, size, palette count, entity count, entity IDs, jigsaw flag and direct pool references.
Templates with entities but no visible blocks appear as text even when previews are on.
The source groups related templates by path. A group does not prove which generation rule placed a specific block in a world.

## Read an original template

```js
const result = await tools.find_game_asset({
  action: "extract_structure", key: "minecraft:shipwreck/with_mast"
})
const input = result.items[0].path
const summary = await tools.inspect_structure({input, action: "summary", palette: 1})
text(summary.message)
const view = await tools.preview_structure({input, palette: 1})
if (view.image) image(view.image)
```

Extraction copies the original NBT under the bound mod's `.preview/vanilla/1.21.1/data/minecraft/structure/` directory.
Use `keys` for a batch. Existing edits stay intact.
`search_structure`, `inspect_structure` and `preview_structure` use palette index 0 by default.
A shipwreck with eight palettes supports indices 0 through 7. The index selects block states for the same positions.
The original file keeps all palettes. Keep game references local and use your own building for distribution.

## Template entities

For mobs that appear when the game places a structure, see the [recipe example](recipe-api.md#template-entities).
For later events such as opening a chest, the mod controls when and how often to spawn the mob.

**Find templates that contain a cat**

`find_game_asset`

```json
{ "action": "search_structure", "query": "minecraft:cat" }
```

**Inspect a template after extraction or export**

`inspect_structure`

```json
{
  "action": "entities",
  "input": ".preview/vanilla/1.21.1/data/minecraft/structure/village/common/animals/cat_black.nbt",
  "includeNbt": true
}
```

Each record in `result.entities` has an ID, local `pos`, integer `blockPos` and the stored rotation if present.
With `includeNbt`, the record also includes its stored `nbt` when it fits.
Compare `shown` with `count` and check `nbtTruncated` before drawing conclusions.
For a block entity such as a chest, use `query` with `includeNbt` instead.
The entity list belongs to the template. Terrain snapshots and combined site queries do not provide this list.
The world copy importer does not support templates with entities.

Block previews show the surrounding space. A stored entity does not prove it will appear or act as intended.
In an authorized client test, check the difficulty before loading the target chunks.
`--world normal` selects terrain. The test starts on peaceful difficulty with natural mob and wandering trader spawning off.
Observe movement and interactions over game ticks. Reopen the same save to check survival or removal.

## Natural generation

A standalone [building recipe](recipe-api.md) exports a template. A [site preview](world.md) places a building on a snapshot.
Natural generation also needs world generation rules in the mod's resources.
The [waystation recipe](../../reference/structure/waystation/build.mjs) builds a 9 × 10 × 9 shelter with a supply chest.
This example uses three files under `data/waystation/worldgen/`.

- The [structure set](../../reference/structure/waystation/data/waystation/worldgen/structure_set/waystation.json) selects candidate chunks. The dense spacing of six chunks makes the example easier to find.
- The [structure](../../reference/structure/waystation/data/waystation/worldgen/structure/waystation.json) sets the biomes, height, terrain adaptation and starting pool.
- The [template pool](../../reference/structure/waystation/data/waystation/worldgen/template_pool/waystation.json) selects one rigid template. Its ID `waystation:waystation` resolves to `data/waystation/structure/waystation.nbt`.

The example uses a jigsaw size of 1 and a single piece without connectors.
The structure set chooses candidate chunks. The structure restricts the starting biome.
Spacing describes the grid in chunks. A candidate may fail the biome check, so spacing cannot guarantee a distance between buildings.
Changing the weight of a lone template does not change how often the game tries to place the building.

The template projects onto the surface. Its entrance and chest rotate with the piece.

Use `inspect_game_data` to read installed generation rules or loot tables. For example, this table belongs to a vanilla village house.

`inspect_game_data`

```json
{"action":"read","query":"data/minecraft/loot_table/chests/village/village_desert_house.json"}
```

### Build the example

The following commands reproduce it in a new project named `waystation`. Run them from the workspace root.

```sh
node tools/mod-dev/run.ts init waystation blank
node tools/structure/run-build.mjs reference/structure/waystation/build.mjs --out-dir your_mods/waystation/.preview/waystation
```

Copy the example's `data` tree into `your_mods/waystation/src/main/resources/`.
Copy the exported `waystation.nbt` into `src/main/resources/data/waystation/structure/` inside that project.
Keep the recipe and `summary.json` outside the JAR.
Build with `node tools/mod-dev/run.ts build waystation`.

### Terrain and entrances

**Height and ground shape.** A rigid piece keeps its shape on a slope.
The projected height describes one location. The ground at the door can differ after rotation and terrain generation.
The [slope example](terrain.md#simulated-sites) uses `api.projectStart` to estimate the initial placement on a heightmap.
The preview overlays the blocks on fixed terrain. It cannot predict how `beard_thin` will change the slope.
Measure the entrance floor relative to the bottom of the template, including any buried foundation.
If you add layers below the floor, lower the placement by the same number of blocks to keep the original floor height.

The shallow waystation uses `beard_thin`. This setting changes how Minecraft shapes the surrounding terrain near the piece.
With a deep base, the ground can drop below the last step and expose the foundation.
For a structure that supplies its own foundation, consider `none` to leave the surrounding terrain shape alone.
The template still places its blocks. Check for gaps under the floor and for high ground across the path.

**Outdoor clearance.** An omitted position leaves the existing block in place. A preview of the template alone can make that position look empty.
In a rigid template with no processors, a stored `minecraft:air` block clears that position.
Include the approach outside the door, the landing and the headroom above each step.
Keep a walking surface below the air. Extend the path to meet natural ground without cutting a large trench.
Leave positions outside the intended cut unspecified to preserve the landscape.

**Worked example.** The [deep foundation variant](../../reference/structure/waystation/terrain.mjs) adds three layers below the original floor and extends the paved entrance.
Export it separately from the original.

```sh
node tools/structure/run-build.mjs reference/structure/waystation/terrain.mjs --out-dir your_mods/waystation/.preview/terrain
```

Use the same resource paths as the original waystation. Copy the new `waystation.nbt` into the project's `data/waystation/structure/` directory.
In the project's `data/waystation/worldgen/structure/waystation.json`, change only these two fields for this variant.

```json
{
  "start_height": { "absolute": -3 },
  "terrain_adaptation": "none"
}
```

Keep `project_start_to_heightmap` set to `WORLD_SURFACE_WG`. The offset compensates for the three new layers in this template.
The pavement is at local Y 3. The approach starts at `[4, 4, 0]` and the doorway is at `[4, 4, 5]`.
Compare `[4, 4, 1]` with `[2, 4, 1]` using `inspect_structure` with `query`.
The first position contains air. The second has no record.
The chest is at `[4, 4, 9]`. The original client example uses the original coordinates.

For an authorized comparison, rebuild and use fresh normal worlds with the same seed and generation rules.
Vary one setting at a time. Compare the same site and rotation where possible.
Check the route from undisturbed terrain through the doorway to the interior. A route inside the template alone misses the boundary.

### Chest rewards

The [supply table](../../reference/structure/waystation/data/waystation/loot_table/chests/supplies.json) uses two pools. The first gives two loaves of bread.
The second gives one apple or one torch. Separate pools keep the guaranteed item independent of the random choice.
See [Loot Tables](../wiki/neoforged/versioned_docs/version-1.21.1/resources/server/loottables/index.md) for conditions, rolls and weights.

The recipe uses [`api.createBlockNbt`](recipe-api.md#createblocknbtobject) to store the table ID on the chest.
The ID `waystation:chests/supplies` resolves to `data/waystation/loot_table/chests/supplies.json`.
This query reads the template after the copy into the project resources.

`inspect_structure`

```json
{
  "input": "src/main/resources/data/waystation/structure/waystation.nbt",
  "action": "query",
  "block": "minecraft:chest",
  "includeNbt": true
}
```

In Code Mode, each entry in `result.blockEntityData` has a local `pos` and an `nbt` object.
This example stores `nbt.LootTable` at `[4, 1, 6]`. Blocks with the same state can have different data.
Use a smaller region or one position if `result.nbtTruncated` is true or `result.shown` is less than `result.count`.
Long integers outside the safe JavaScript range appear as decimal strings.
The option applies to template queries. Terrain snapshots and combined site queries omit block entity data.
A stored reference does not prove that a table loads or what a player will receive.

### Check a generated building

For an authorized [client test](../behavior-checks.md), copy [Behavior.java](../../reference/structure/waystation/Behavior.java) to the project's `.preview/Behavior.java`.
The coordinates, expected items and search radius belong to this example. Adapt them to the current design.

```sh
node tools/mod-dev/run.ts test waystation --world normal --seed 123 --check generation --check terrain --check loot --check persistence
```

The example locates the structure in a fresh normal world and loads the chunks under the building and the approach.
It checks the structure start, building, supports and entrance. The server opens the chest for a survival player.
Reading inventory slots before opening can trigger loot generation. Check the table ID first.
After taking the supplies, the test rejoins the same world and opens the chest again.
Server interaction does not test mouse input or prove that the player walked to the chest.

A location alone does not prove placement. A single find cannot establish frequency or verify every possible reward.
For a comparison without structures, use the same seed and a separate check for absence at the recorded coordinates.
The example above expects the building to exist.
