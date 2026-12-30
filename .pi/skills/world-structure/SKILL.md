---
name: world-structure
description: "Use for local Java Edition saves, terrain extraction, building previews at a specific location and imports into world copies."
---

# Buildings in existing worlds

Use [mod-creator](../mod-creator/SKILL.md) for scope and authorization.
Use [minecraft-builder-skill](../minecraft-builder-skill/SKILL.md) for the building itself.

## Find the site

Use `inspect_world` to identify the save and inspect the actual terrain.
Use `inspect_structure` with `heightmap` to compare surface heights and materials in a [terrain snapshot](../../../docs/structure/terrain.md#read-a-terrain-snapshot).
Reuse the heightmap results when you analyze the same terrain.
Use a regional `query` for hidden blocks, underground layers or block states.
Use `summary` for material types and counts.
Use `slice` to see the layout on one plane.
In a recipe, `api.heightmapFrom` reads the same surface.
A player's last position or world spawn can help locate a site. Neither proves where the player lives.
Use visible landmarks and the player's description. Ask for a location if the evidence is ambiguous.

## Design and review

Propose the building and its site. Keep import separate from the design proposal.
Show the placement card and its effects before the player decides whether to import.

Keep the terrain snapshot separate from the finished structure.
Fit the design to the surrounding ground, paths and existing buildings.

Standalone structures and terrain snapshots use local coordinates.
Combined site queries use [world coordinates](../../../docs/structure/world.md).

Use `inspect_structure` with `site` to examine the building and surrounding terrain together, including walking routes.

Use `preview_structure` with terrain to review the placement.
Use `stats` for totals and `changes` for individual block changes.
Check what the building replaces and what lies outside the snapshot.

## Delivery

Use `render_structure_card` with the terrain and position for an interactive site preview.
Share the placement card and the building NBT in chat and on the [result page](../mod-page/SKILL.md).
Explain the effects on existing blocks and any unknown areas.
A saved site records a choice on the card. It leaves the world unchanged.
For revisions, check the player's saved position and comments.

## Import

For an authorized import, use `import_structure` with the saved site card.
Explain which world copy to open and what changed.
If the site has changed, review the new effects with the player.
For manual placement, see the [placement guide](../../../docs/structure/placement.md).
