---
name: item-icon
description: "Use for creating or revising a Minecraft item icon and sharing the artwork with the player."
---

# Item icon

## Identify the artwork

Match the item model to its texture layers. Check canvas size, tint, transparent margins and animation metadata.
Check the current PNG and matching resource pack. For new vanilla-style art, start at 16 by 16 pixels unless the target suggests another size.
See [item style](../../../docs/art/item-style.md) for visual considerations.

## Choose the artwork

Prefer a suitable vanilla texture when it fits the player's request.
Use `find_game_asset` to locate or compare candidates by shape and purpose, even when the colors differ.
Match the silhouette and inventory use. Check the layer order, tint and any model overrides.
Reuse the original resource key if the appearance already fits.
For color changes, prefer `process_2d_asset` on a copy. A mask can protect unrelated details.
See [vanilla textures and color changes](../../../docs/art/vanilla-textures.md) for model lookup, batch edits and outlines.

Delegate icon creation or revision to `artist-2d` with `subagent`. Leave the drawing method to the artist.
For new icons, request a finished drawing with a subtle outline from `process_2d_asset`. Avoid a second outline on existing artwork.
For a character grid, see [pixel grids](../../../docs/art/pixel-grid.md).
Keep aligned layers together.

For revisions, start from the current image and apply the player's feedback. Preserve unrelated edits.

## Review and delivery

Check readability at inventory size and transparency. Let the artist choose how to preview the icon.
Verify the intended layer and model reference.
For mod changes, use [mod-creator](../mod-creator/SKILL.md) for integration. A simulated view cannot verify in-game appearance.

As soon as you judge that a draft meets the player's request, share it on the Art Card. Let the player decide whether to refine it further.
Deliver each item icon with `render_art_card` using kind `item`, the player's language and one stable ID per asset.
Show the finished PNG and its Art Card together using [how-to-speak](../how-to-speak/SKILL.md).
Include the icon and card on the mod's [result page](../mod-page/SKILL.md). Reuse the card ID for revisions.
