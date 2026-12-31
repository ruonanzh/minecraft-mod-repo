---
name: entity-texture
description: "Use for mob skins, variants and separate texture layers on an existing Minecraft entity model."
---

# Entity textures

Match the appearance to the intended mob, variant and state.
Distinguish a new mob's skin from a change to all mobs that use a shared texture.
Use `find_game_asset` to compare [vanilla textures and layers](../../../docs/entities/textures.md).

## Artwork

Give `artist-2d` the player's visual request, the matching resource key or current PNG and the intended model.
Keep the UV layout and the transparent parts of each layer.
Leave drawing and preview choices to the artist.
For changes, include the player's comments and preserve unrelated edits.

## Review and delivery

Match the finished PNG to the renderer and state that use it.
Use `render_art_card` with kind `entity` and a stable ID for each finished texture.
Show the PNG and its card together. Group related variants on the [result page](../mod-page/SKILL.md).
The card shows the flat texture. Identify any in-game views separately.
Follow [mod-creator](../mod-creator/SKILL.md) for gameplay checks and delivery.
