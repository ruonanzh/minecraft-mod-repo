---
name: world-generation
description: "Use for structures that generate naturally in new chunks, including biome choices, terrain fit and optional rewards."
---

# Naturally generated structures

Use [mod-creator](../mod-creator/SKILL.md) for scope, proposals and authorization.
Use [minecraft-builder-skill](../minecraft-builder-skill/SKILL.md) for the building itself.
For a chosen location in a specific save, see [world-structure](../world-structure/SKILL.md).

## What the player encounters

Describe the surroundings, how often the player might find the building and what they can do there.
Include rewards when they matter. Distinguish guaranteed supplies from possible finds.
Explain which choices affect the design. A biome alone cannot guarantee a flat site or a particular view.

## Choosing the generation rules

Use `inspect_game_data` to compare relevant vanilla rules, biome tags and loot tables.
The [natural generation reference](../../../docs/structure/vanilla.md#natural-generation) connects a single building to its placement rules.
Choose a design that fits the request. The example uses dense spacing for testing.

Follow the route from natural ground outside the footprint to the interior, including after rotation.
A [simulated slope](../../../docs/structure/terrain.md#simulated-sites) can reveal entrance height differences.
Compare the approach with route access. A route can go around an obstacle. The preview does not simulate terrain adaptation.
With a deep foundation, terrain adaptation can lower the ground around the entrance.
For buried entrances, reserve explicit air along the outdoor approach as well as indoors.
See [terrain and entrances](../../../docs/structure/vanilla.md#terrain-and-entrances) for examples.

For a reward container, compare its stored `LootTable` with the intended table.
Use `inspect_structure` with `query` and `includeNbt` to read the exported template.

For mobs that appear with a building, see [template entities](../../../docs/structure/vanilla.md#template-entities).
For an individual NPC at a generated site, see the [waystation merchant example](../../../reference/waystation_merchant/build.mjs).
Use `inspect_structure` with `entities` to check the exported template.
A block preview cannot show mob behavior.

## Evidence and delivery

A preview shows the template. A successful build does not establish natural generation.
For authorized gameplay tests, see [client checks](../../../docs/behavior-checks.md) and the [worked example](../../../docs/structure/vanilla.md#check-a-generated-building).
Check the generated site and the requested interactions. Distinguish a located start from a building the player can use.

Share the structure card, NBT and mod JAR with the [result page](../mod-page/SKILL.md).
Explain where to look in new chunks and what the player may find.
Existing terrain stays as it was. Report the conditions you tested and any limits.
