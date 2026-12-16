# Workspace references

## Game and loader

[The workspace manifest](../mod-repo.json) pins the game, loader, Java toolchain, development template, and artifact paths.
The target platforms are Windows and macOS.

The launcher root contains profiles and shared versions. The selected profile points to an instance directory called `gameDir`.
Installed mods belong in that instance's `mods/` directory. The source stays in the bound project under `your_mods/`.

The main JAR contains `META-INF/neoforge.mods.toml`. Its `modId` identifies the mod. The display name and the JAR filename can differ.
In the lamp example, `javafml` and `loaderVersion` identify the language loader. The `neoforge` dependency specifies the NeoForge version range.

## Find evidence for Minecraft Java Edition 1.21.1 and NeoForge 21.1.268

| Question | Reference |
|---|---|
| Right-click, use an item on a block or entity | [Item and block methods](wiki/minecraft/items-blocks.md) |
| Cancel default behavior, hand, event bus, client or server | [Interaction events](wiki/neoforge/events.md) |
| Add a block or item, register an ID | [Registries](wiki/neoforge/registries.md) |
| Localized names, namespaces, textures and overrides | [Resource paths](wiki/minecraft/resources.md) |
| Change ingredients, crafting layout, tags or output | [Recipes and the source editor](wiki/minecraft/recipes.md) |
| Change drops, conditions or rewards | [Loot tables and modifiers](wiki/minecraft/loot.md) |
| Initialize, compile, inspect build inputs or run example tests | [ModDevGradle and commands](wiki/tools/moddevgradle.md) |
| Test behavior in an isolated world | [Custom client checks](behavior-checks.md) |

[Local inspection](../.pi/extensions/inspect-game-code.ts) uses `inspect_game_code` in development sessions.
`search` matches archive paths. `read` takes an exact entry path. `members` takes a qualified class name with `$` for nested classes.
`translate` accepts a language key or text and a `locale`. Check the returned archive and build before relying on a match.
Project sources live separately in the bound directory. Recheck affected entries when versions change.

## Optional source examples

- [Hello Pi](../reference/hello-pi/src/main/java/dev/gameragent/hellopi/HelloPi.java) adds a title screen button that toggles a clock.
- [Waystation Lamp](../reference/pi-lamp/src/main/java/dev/gameragent/lamp/PiLamp.java) registers a block and item. An empty hand toggles its light.
- [Lamp manifest](../reference/pi-lamp/src/main/resources/META-INF/neoforge.mods.toml) declares the mod ID and its game and loader dependencies.
- [Block states](../reference/pi-lamp/src/main/resources/assets/pi_lamp/blockstates/waystation_lamp.json) select a model for each light state.
- [Crafting recipe](../reference/pi-lamp/src/main/resources/data/pi_lamp/recipe/waystation_lamp.json) defines the ingredients and output.

These are source examples. They do not include build projects, launcher profiles, or test worlds.

- For comments and follow-up requests, see [the page workflow](../.pi/skills/mod-page/SKILL.md).
