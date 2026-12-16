---
name: item-block
description: "Use for creating or revising the single-player Waystation Lamp."
---

# Waystation Lamp

## Inputs

Confirm light level 15 or 10, the metal and the pane appearance.
Follow `mod-creator` for proposal approval, project binding and the meaning of `NAME`.

## Procedure

1. Start new projects from `pi-lamp`. Keep the registered ID `pi_lamp:waystation_lamp` across revisions.
2. For brightness, follow `mod-creator`. For metal and pane changes, follow `recipe-loot` and `texture-model` respectively.

## Acceptance

Run the matching build, validation and single-player test in `mod-creator`.
Check crafting, inventory and placement. Toggle twice empty-handed. Check the requested light level and zero when off.
Save and exit with the lamp lit. Reopen the same isolated world and check the stored state and light level.

## Recovery

If placement fails, compare the block and item registrations against the example. Check the block state and model links.
After a fix, rebuild and repeat acceptance.
