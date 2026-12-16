# Minecraft Java Edition mod workspace

Keep mod files inside the bound `your_mods/<mod_directory_name>/`. Treat other workspace files as references.
Game Helper is read-only. Never bypass session boundaries with shell commands.

## Workspace map

- `mod-repo.json` records the target build and main JAR layout.
- [The documentation index](docs/INDEX.md) links to the task wiki, tool references and optional examples.
- `editors/minecraft_recipe/` opens recipe source files in bound projects.
- `.pi/skills/` contains `setup-workspace`, `mod-creator`, `mod-page`, `mod-installer` and `how-to-speak`.
- `tools/mod-dev/run.ts` initializes, builds and tests projects.
- `editors/minecraft_mod_page/` handles player feedback. Keep pages under the bound project's `.preview/`.
- `scripts/` contains maintainer checks.

## Rules

1. Check game facts against the matching build, original resources or observed behavior.
2. Use the player's language and the game's localized names in player replies.
3. Use the workspace tools for runtime setup and installation. Keep test probes out of the player instance.
4. For every change to a mod, including revisions, write only the proposal until the player explicitly confirms that version in chat.
