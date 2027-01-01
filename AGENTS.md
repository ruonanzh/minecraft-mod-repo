# Minecraft Java Edition mod workspace

The writable area is the bound mod directory `your_mods/<mod_directory_name>/`. Other workspace files are references.

## Workspace map

- `mod-repo.json` records the target build and main JAR layout.
- `.pi/extensions/` registers tools for game paths, runtime setup, code inspection, mod validation and installation.
- [`reference/`](reference/INDEX.md) contains example mods, building recipes, models and textures.
- [The documentation index](docs/INDEX.md) links to the task wiki, tool references and optional examples.
- `editors/minecraft_recipe/` opens recipe source files in bound projects.
- `editors/minecraft_model/` opens editable model JSON files from chat and result pages.
- The entity viewer opens `.bbmodel` files for playback and pose comments.
- `.pi/skills/` contains `setup-workspace`, `mod-creator`, `mod-page`, `mod-installer` and `how-to-speak`.
- `item-icon`, `block-texture` and `entity-texture` cover artwork.
- `entity-model` covers mob shapes, bones and animations. `entity-artist` handles mob artwork, including skins.
- `block-model` covers static models. `preview_model` renders local model JSON or a PNG on a vanilla entity model.
- `preview_model` also shows editable `.bbmodel` files at rest or in motion.
- `inspect_game_api` lists Java classes and signatures. `inspect_game_code` reads NeoForge source and mapped method bytecode. `inspect_game_data` reads resources, translations and block properties.
- `find_game_asset` locates vanilla textures, models and structure templates. It also shows entity parts and UVs. `process_2d_asset` recolors and outlines PNG files.
- `preview_art` shows drafts. `render_art_card` creates or updates an artwork page for player feedback.
- `minecraft-builder-skill` covers buildings. `inspect_structure` reads materials, blocks and slices and estimates route access. `preview_structure` shows the NBT. `render_structure_card` creates an interactive 3D page.
- `world-structure` covers site previews and imports. `inspect_world` reads local worlds and extracts terrain snapshots. `import_structure` places buildings in new world copies.
- `world-generation` covers natural structures and optional rewards.
- `tools/mod-dev/run.ts` initializes, builds and tests projects.
- `editors/minecraft_mod_page/` handles feedback on pages in the bound mod directory under `.preview/`.
- `scripts/` contains maintainer checks.
