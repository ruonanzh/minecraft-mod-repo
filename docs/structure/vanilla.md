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
Search by a template key, an English name or a Chinese keyword. Search names include aliases where the game has no translation.
The default preview shows up to four parts. Set `limit` to show up to 12, or use `preview: false` for up to 20 text results.
Text search includes templates that contain only markers or air. A preview can follow a marker's pool to a visible part.
Each item in `result.items` includes the template key, size, palette count, entity count, jigsaw flag and direct pool references.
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

## Natural generation

A standalone [building recipe](recipe-api.md) exports a template. A [site preview](world.md) places a building on a snapshot.
Natural generation also needs world generation rules in the mod's resources.
The [waystation recipe](../../reference/structure/waystation/build.mjs) builds a 9 × 10 × 9 shelter.
This example uses three files under `data/waystation/worldgen/`.

- The [structure set](../../reference/structure/waystation/data/waystation/worldgen/structure_set/waystation.json) selects candidate chunks. The dense spacing of six chunks makes the example easier to find.
- The [structure](../../reference/structure/waystation/data/waystation/worldgen/structure/waystation.json) sets the biomes, height, terrain adaptation and starting pool.
- The [template pool](../../reference/structure/waystation/data/waystation/worldgen/template_pool/waystation.json) selects one rigid template. Its ID `waystation:waystation` resolves to `data/waystation/structure/waystation.nbt`.

The example uses a jigsaw size of 1 and a single piece without connectors.
The following commands reproduce it in a new project named `waystation`. Run them from the workspace root.

```sh
node tools/mod-dev/run.ts init waystation blank
node tools/structure/run-build.mjs reference/structure/waystation/build.mjs --out-dir your_mods/waystation/.preview/waystation
```

Copy the example's `data` tree into `your_mods/waystation/src/main/resources/`.
Copy the exported `waystation.nbt` into `src/main/resources/data/waystation/structure/` inside that project.
Keep the recipe and `summary.json` outside the JAR.
Build with `node tools/mod-dev/run.ts build waystation`.

Use the [client checks](../behavior-checks.md) for authorized in-game tests. A template preview cannot verify natural generation.
In a fresh normal world, locate the registered structure and load its chunks.
Check for a valid structure start, a piece, the lodestone in the floor and a clear entrance.
Compare the same coordinates with structure generation off. A successful sample does not establish the overall spawn frequency.
