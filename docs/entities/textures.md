# Entity textures

## Find the visible layers

A resource key identifies one PNG. An entity can use different images for variants, states, markings and equipment.
The numbered preview shows flat images. The entity ID and role identify known matches.

`find_game_asset`

```json
{"action":"search","type":"entity","queries":["wolf","cat"],"limit":4}
```

A role such as `base` or `variant` can identify a body texture.
Roles such as `collar`, `armor` or `eyes` identify separate layers.
For exact paths, use the resource key. Name searches depend on the installed language data.

## Match the model

In 1.21.1, wolf variant files name the wild, tame and angry textures.

`inspect_game_data`

```json
{"action":"read","query":"data/minecraft/wolf_variant/pale.json"}
```

For this variant, `entity/wolf/wolf_tame` is the tame body. `entity/wolf/wolf_collar` is a separate layer.
The renderer and model determine where the pixels appear. A flat image cannot establish their orientation.
The [vanilla texture tools](../art/vanilla-textures.md) support extraction, masks and recoloring.

Preserve the pixel regions that the model uses for each face. The same region can cover more than one part.
Keep transparent areas clear. An icon outline can put seams on the model.
A shared vanilla path affects other users of that resource. A separate namespace lets a custom renderer select its own skin.
See [entity artwork](../../.pi/skills/entity-texture/SKILL.md) for feedback and delivery.
