# Crafting inputs and output

Checked 2026-12-16 with Minecraft Java Edition 1.21.1 and NeoForge 21.1.268.
[Local inspection](../../INDEX.md) and [versioned documentation](https://docs.neoforged.net/docs/1.21.1/resources/server/recipes/).

Local `read` entries under `data/minecraft/recipe/` show two [built-in formats](https://docs.neoforged.net/docs/1.21.1/resources/server/recipes/builtin/).

| Entry | Inputs | Output |
|---|---|---|
| `crafting_table.json` | `minecraft:crafting_shaped` uses `pattern` rows and a shared `key` referring to the `minecraft:planks` tag. | `result.id` identifies the table. `result.count` is one. |
| `oak_planks.json` | `minecraft:crafting_shapeless` lists the `minecraft:oak_logs` tag in `ingredients`. | The result contains four planks. |

An [ingredient](https://docs.neoforged.net/docs/1.21.1/resources/server/recipes/ingredients/) can identify an exact `item` or a `tag` of alternatives.
Changing a shared key affects every matching cell. Spaces preserve empty slots. Repeated list entries represent separate inputs.

## Player edits

The `minecraft_recipe` editor targets `your_mods/<mod_directory_name>/src/main/resources/data/<namespace>/recipe/<path>.json`.
Link the actual source in chat with a localized Markdown label and forward slashes. Nested paths retain every directory.
Generated recipes belong to their generator. Unsupported structures need source review to avoid losing fields.
A saved source, packaged recipe and observed craft are separate evidence. Only play can establish consumption, remaining items and output.
