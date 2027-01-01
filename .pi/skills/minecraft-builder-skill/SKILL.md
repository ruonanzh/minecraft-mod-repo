---
name: minecraft-builder-skill
description: "Use for designing, generating, previewing or revising Minecraft buildings made of blocks and exporting Java Edition structure NBT."
---

# Minecraft structures

Use [mod-creator](../mod-creator/SKILL.md) for project scope and proposals.
Match the player's setting, scale and intended use.
Describe the layout, materials and how the structure fits the site.
For a new structure, share the proposal page first. Wait for the player's confirmation before building.

The parent assigns construction and revisions to `structure-builder` through `subagent`.
The builder handles the recipe, NBT and previews.
The parent handles proposals, integration, structure cards and delivery.

## Building with blocks

Choose the construction method and exact block positions for the design.
For revisions, read the current source and preserve unrelated player changes.

The local builder runs JavaScript recipes and writes a vanilla structure `.nbt` file.
Keep the editable recipe and output in the bound mod directory.
Run the builder from the workspace root with your own paths.

```sh
node tools/structure/run-build.mjs "your_mods/<mod_directory_name>/build.mjs" --out-dir "your_mods/<mod_directory_name>/structures"
```

- [Recipe API](../../../docs/structure/recipe-api.md) covers block placement, shapes, NBT and export options.
  In a recipe, `api.pick` mixes materials by weight at each coordinate. `api.forRing` and `api.forDisk` visit circular areas. `api.curve` measures distance to a smooth path.
  `api.randomAt` gives repeatable variation by coordinate.
  `api.outline` traces the edge of a filled area on one horizontal plane. Examples include a platform railing or a courtyard wall.
  `api.connectivity` finds disconnected groups, endpoints and isolated cells on one horizontal plane. It does not check whether a player can walk between levels. It can reveal gaps in railings, walls or paths where blocks touch only at corners.
- Build independent structures in [local coordinates](../../../docs/structure/composition.md) with `api.createStructure`. Use `api.place` to position each part in the scene.
  This lets you move or reuse a building without rewriting its internal coordinates.
- Use `api.heightmap` to store and query [ground heights](../../../docs/structure/terrain.md). Choose your own terrain generation algorithm.
  Use `map.get` and `map.set` for individual columns, `map.flatten` for building sites and `api.placeOnTerrain` for foundations.
  For a simulated site, return `terrain` with its `origin` from a separate recipe.
  Use `api.projectStart` to estimate the position of a single rigid starting piece.
  See the [slope example](../../../docs/structure/terrain.md#simulated-sites).
- [Structure API](../../../docs/structure/structure.md) covers coordinates, state updates and block properties.

Use `inspect_game_data` with `block_states` to check vanilla block properties and defaults. Pass several block IDs in `queries` to check them together.

`inspect_game_data`

```json
{"action":"block_states","queries":["oak_stairs","chest"]}
```

### Building examples

When the design resembles a [vanilla structure](../../../docs/structure/vanilla.md), look up similar templates with `find_game_asset` and `search_structure`.
Compare the numbered previews for proportions, layout, materials and construction details. Adapt useful ideas to the player's design.
Use `extract_structure` to inspect the original NBT.
A template can be one part of a larger building.

Choose a relevant example when it helps with the design or implementation.

- [Hillside Villa](../../../reference/structure/hillside-villa.mjs) — Modern architecture, offset floors, furnished interiors, hillside landscaping and an infinity pool.
- [Island Lighthouse](../../../reference/structure/island-lighthouse.mjs) — Coastal terrain, tapered towers, winding paths, reefs and connected buildings.
- [Celestial Forge](../../../reference/structure/celestial-forge.mjs) — Large fantasy structures, procedural geometry, reusable parts, local coordinates and terrain placement.
- [Waystation merchant](../../../reference/waystation_merchant/build.mjs) — A wooden door, a counter and a [route from the porch to a customer position](../../../docs/structure/reachability.md#waystation-merchant).

See the [reference index](../../../reference/INDEX.md#buildings) for previews and source files.
Study the relevant sections and adapt the ideas to the player's request.

## Review and delivery

Use `preview_structure` to see the building. Choose views that help you judge the design.
Use `hide` to [reveal interiors in a preview](../../../docs/structure/structure.md#preview-interiors).
For a site in an existing world, use [world-structure](../world-structure/SKILL.md).
For natural generation, use [world-generation](../world-generation/SKILL.md).
Use `inspect_structure` for material counts, block positions or slices through hidden areas.
For [routes between levels](../../../docs/structure/reachability.md), use `api.reachability` in a recipe or `inspect_structure` with `reachability` on the exported NBT.
This estimates access from foot positions. It cannot confirm gameplay.
A preview shows the structure with Lodestone's default textures. It cannot confirm in-game placement or behavior.
Share the interactive card from `render_structure_card` and the finished NBT in chat and on the [result page](../mod-page/SKILL.md).
For import and placement instructions, see the [Java Edition placement guide](../../../docs/structure/placement.md).
Use the returned links and the player's language.
