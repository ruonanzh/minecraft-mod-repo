---
name: block-texture
description: "Use for creating or revising a Minecraft block texture and sharing the artwork with the player."
---

# Block texture

## Identify the artwork

Match the block state and model to each visible face. Check UVs, rotation, shared textures and variants.
Check the current PNG and matching resource pack. For new vanilla-style art, start at 16 by 16 pixels unless the target suggests another size.
See [block style](../../../docs/art/block-style.md) for visual considerations.

## Delegate drawing

Use `subagent` with `block-artist`. Send independent assets in parallel with `tasks`, one artist per asset.
Keep related faces together when they share edges or direction.
Describe the look, dimensions, mod path, output path and purpose of any references in the task.
For a revision, include the latest PNG path and player feedback. Preserve unrelated edits.
Leave technique to the artist. Exchange paths and observations in conversation.

## Review and delivery

Inspect seams and orientation with the tile and cube views of `preview_art`.
Supply top and right PNG paths when the cube uses different faces. Check actual UVs separately.
For mod changes, use [mod-creator](../mod-creator/SKILL.md) for integration. A simulated view cannot verify in-game appearance.

Deliver each block texture with `render_art_card` using kind `block`, the player's language and one stable ID per asset.
Link related cards together using [mod-page](../mod-page/SKILL.md). Reuse each ID for revisions.
