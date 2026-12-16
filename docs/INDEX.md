# Workspace references

## Game and loader

[The workspace manifest](../mod-repo.json) pins the game, loader, Java toolchain, development template, and artifact paths.
The target platforms are Windows and macOS.

The launcher root contains profiles and shared versions. The selected profile points to an instance directory called `gameDir`.
Installed mods belong in that instance's `mods/` directory. The source stays in the bound project under `your_mods/`.

The main JAR contains `META-INF/neoforge.mods.toml`. Its `modId` identifies the mod. The display name and the JAR filename can differ.
In the lamp example, `javafml` and `loaderVersion` identify the language loader. The `neoforge` dependency specifies the NeoForge version range.

## Original examples

- [Station Coordinates](../reference/station-coordinates/src/main/java/dev/gameragent/Main.java) reports a gold block's position. Use [interaction](../.pi/skills/interaction/SKILL.md) for paper and feather checks.

- [Hello Pi](../reference/hello-pi/src/main/java/dev/gameragent/hellopi/HelloPi.java) adds a title screen button that toggles a clock.
- [Waystation Lamp](../reference/pi-lamp/src/main/java/dev/gameragent/lamp/PiLamp.java) registers a block and item. An empty hand toggles its light.
- [Lamp manifest](../reference/pi-lamp/src/main/resources/META-INF/neoforge.mods.toml) declares the mod ID and its game and loader dependencies.
- [Block states](../reference/pi-lamp/src/main/resources/assets/pi_lamp/blockstates/waystation_lamp.json) select a model for each light state.
- [Crafting recipe](../reference/pi-lamp/src/main/resources/data/pi_lamp/recipe/waystation_lamp.json) defines the ingredients and output.

These are source examples. They do not include build projects, launcher profiles, or test worlds.

## Match a request to a check

- For a title screen clock, use the `hello-pi` template and the `title-clock` scenario.
- For a switchable lamp, follow [item-block](../.pi/skills/item-block/SKILL.md). Check [crafting](../.pi/skills/recipe-loot/SKILL.md) and [pane appearance](../.pi/skills/texture-model/SKILL.md) with `waystation-lamp`.
- For a second brightness change, keep the same project. See [the creation workflow](../.pi/skills/mod-creator/SKILL.md) for the revised check.
- For comments and follow-up requests, see [the page workflow](../.pi/skills/mod-page/SKILL.md).

## Maintenance

[Source inventory](sources.md) records the pinned revisions and local adaptations.
