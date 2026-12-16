---
name: recipe-loot
description: "Use for switching the single-player Waystation Lamp recipe between copper and iron."
---

# Lamp recipe

## Inputs

Confirm the metal. Loot changes and standalone data packs remain unverified.
Follow `mod-creator` for proposal approval, project binding and the meaning of `NAME`.

## Procedure

1. Open `src/main/resources/data/pi_lamp/recipe/waystation_lamp.json`.
2. For the iron revision, change only key `C` from `minecraft:copper_ingot` to `minecraft:iron_ingot`. Preserve the pattern.

## Acceptance

Run the matching build, validation and single-player test in `mod-creator`.
Craft in survival. Check consumption of one ingot, two glass blocks, one torch and one redstone dust.
Expect one lamp. Check that the other metal fails.

## Recovery

If crafting fails, compare the pattern, keys and output with the reference recipe. Check the selected metal.
After a fix, rebuild and repeat acceptance.
