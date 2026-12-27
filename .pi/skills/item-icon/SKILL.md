---
name: item-icon
description: "Use for creating or revising a Minecraft item icon and sharing the artwork with the player."
---

# Item icon

## Identify the artwork

Match the item model to its texture layers. Check canvas size, tint, transparent margins and animation metadata.
Check the current PNG and matching resource pack. For new vanilla-style art, start at 16 by 16 pixels unless the target suggests another size.
See [item style](../../../docs/art/item-style.md) for visual considerations.

## Draw the artwork

Draw the requested artwork yourself. Choose your own drawing method. For a character grid, see docs/art/pixel-grid.md.
Keep aligned layers together.

For revisions, start from the current image and apply the player's feedback. Preserve unrelated edits.

## Review and delivery

Inspect small-size readability and transparency with the inventory and zoom views of `preview_art`.
Verify the intended layer and model reference.
For mod changes, use [mod-creator](../mod-creator/SKILL.md) for integration. A simulated view cannot verify in-game appearance.

As soon as you judge that a draft meets the player's request, share it on the Art Card. Let the player decide whether to refine it further.
Deliver each item icon with `render_art_card` using kind `item`, the player's language and one stable ID per asset.
Link related cards together using [mod-page](../mod-page/SKILL.md). Reuse each ID for revisions.
