---
name: item-icon
description: "Use for creating or revising a Minecraft item icon and sharing the artwork with the player."
---

# Item icon

## Identify the artwork

Match the item model to its texture layers. Check canvas size, tint, transparent margins and animation metadata.
Check the current PNG and matching resource pack. For new vanilla-style art, start at 16 by 16 pixels unless the target suggests another size.
See [item style](../../../docs/art/item-style.md) for visual considerations.

## Delegate drawing

Use `subagent` with `item-artist`. Send independent assets in parallel with `tasks`, one artist per asset.
Keep aligned layers together.

Pass the player's visual request in their own words.
Include only required dimensions, output paths and supplied references.

Leave unspecified visual details and drawing methods to the artist.
Do not repeat the artist's instructions.

For revisions, include the current image and the player's feedback.

## Review and delivery

Inspect small-size readability and transparency with the inventory and zoom views of `preview_art`.
Verify the intended layer and model reference.
For mod changes, use [mod-creator](../mod-creator/SKILL.md) for integration. A simulated view cannot verify in-game appearance.

Deliver each item icon with `render_art_card` using kind `item`, the player's language and one stable ID per asset.
Link related cards together using [mod-page](../mod-page/SKILL.md). Reuse each ID for revisions.
