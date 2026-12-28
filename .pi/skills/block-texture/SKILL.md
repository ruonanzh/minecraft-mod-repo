---
name: block-texture
description: "Use for creating or revising a Minecraft block texture and sharing the artwork with the player."
---

# Block texture

## Identify the artwork

Match the block state and model to each visible face. Check UVs, rotation, shared textures and variants.
Check the current PNG and matching resource pack. For new vanilla-style art, start at 16 by 16 pixels unless the target suggests another size.
See [block style](../../../docs/art/block-style.md) for visual considerations.

## Choose the artwork

Prefer a suitable vanilla texture when it fits the player's request.
Use `find_game_asset` to locate or compare candidates by shape and purpose, even when the colors differ.
Match the material and how the faces meet. Inspect model face assignments, tint, variants and rotation.
Reuse the original resource key if the appearance already fits.
For color changes, prefer `process_2d_asset` on a copy. A mask can protect unrelated details.
See [vanilla textures and color changes](../../../docs/art/vanilla-textures.md) for model lookup, batch edits and outlines.

Delegate independent textures to `artist-2d` with `subagent`. Leave the drawing method to the artist.
Keep textures for a custom model with its `artist-3d`.
For a character grid, see [pixel grids](../../../docs/art/pixel-grid.md).
Keep related faces together when they share edges or direction.

For revisions, start from the current image and apply the player's feedback. Preserve unrelated edits.

## Review and delivery

Inspect seams and orientation with the tile and cube views of `preview_art`.
Supply top and right PNG paths when the cube uses different faces. Check actual UVs separately.
For mod changes, use [mod-creator](../mod-creator/SKILL.md) for integration. A simulated view cannot verify in-game appearance.

As soon as you judge that a draft meets the player's request, share it on the Art Card. Let the player decide whether to refine it further.
Deliver each block texture with `render_art_card` using kind `block`, the player's language and one stable ID per asset.
Show the finished texture and its Art Card together using [how-to-speak](../how-to-speak/SKILL.md).
Use the tile or cube preview to show how faces meet. Group related cards on the [result page](../mod-page/SKILL.md).
Reuse each card ID for revisions.
