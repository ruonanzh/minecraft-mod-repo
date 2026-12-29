---
name: minecraft-builder-skill
description: "Use for designing, generating, previewing or revising Minecraft buildings made of blocks and exporting Java Edition structure NBT."
---

# Minecraft structures

Use [mod-creator](../mod-creator/SKILL.md) for project scope and proposals.
Match the player's setting, scale and intended use. Choose the layout, materials and construction method.
For revisions, read the current source and preserve unrelated player changes.

## Building with blocks

The local builder runs JavaScript recipes and writes a vanilla structure `.nbt` file.
Keep the editable recipe and output in the bound mod directory.
Run the builder from the workspace root with your own paths.

```sh
node tools/structure/run-build.mjs "your_mods/<mod_directory_name>/build.mjs" --out-dir "your_mods/<mod_directory_name>/structures"
```

- [Recipe API](../../../docs/structure/recipe-api.md) covers block placement, shapes, NBT and export options.
- [Structure API](../../../docs/structure/structure.md) covers coordinates, state updates and block properties.
- Search [preview block states](../../../docs/structure/default-pack-block-states.md) by block ID for values the renderer recognizes.
- [Celestial Forge](../../../reference/structure/celestial-forge.mjs) shows how to combine procedural shapes in a large build.

## Review and delivery

Use `preview_structure` to see the building. Choose views that help you judge the design.
A preview shows the structure with Lodestone's default textures. It cannot confirm in-game placement or behavior.
Share the interactive card from `render_structure_card` and the finished NBT in chat and on the [result page](../mod-page/SKILL.md).
Use the returned links and the player's language.
