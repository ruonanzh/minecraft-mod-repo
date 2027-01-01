# Entity textures

For a new shape or motion, see [entity models and animations](models.md).

## Find the visible layers

A resource key identifies one PNG. An entity can use different images for variants, states, markings and equipment.
The numbered preview shows flat images. Known matches include the entity ID, role and model layer when available.

`find_game_asset`

```json
{"action":"search","type":"entity","queries":["wolf","cat"],"limit":4}
```

A role such as `base` or `variant` can identify a body texture.
Roles such as `collar`, `armor` or `eyes` identify separate layers.
For exact paths, use the resource key. Name searches depend on the installed language data.

## Match the model

For parent paths, local pivots and initial rotations, see [vanilla bones](models.md#vanilla-bones).
The bone hierarchy includes joints with no painted faces.

In 1.21.1, wolf variant files name the wild, tame and angry textures.

`inspect_game_data`

```json
{"action":"read","query":"data/minecraft/wolf_variant/pale.json"}
```

For this variant, `entity/wolf/wolf_tame` is the tame body. `entity/wolf/wolf_collar` is a separate layer.
The renderer and model determine where the pixels appear. A flat image cannot establish their orientation.
The [vanilla texture tools](../art/vanilla-textures.md) support extraction, masks and recoloring.

## Model layers and face UVs

The model key names a vanilla layer. The default layer is `main`.
The optional `texture` selects a vanilla PNG for the preview and pixel coordinates.

`find_game_asset`

```json
{"action":"entity_model","key":"minecraft:cat#main","texture":"entity/cat/tabby"}
```

The summary lists pixel boundaries from the top left. The right and bottom edges are exclusive.
Parts with identical sets of face regions share pixels. Editing one can change the others.
In Code Mode, `result.parts` includes the part path, cube index, faces and `sharedWith`.
Each face uses the nearest view in the default pose. Sloping faces can share a view.
Each `uv` array gives four pixel coordinate pairs clockwise from the upper left in that view.
This preserves flips and rotations. Scale the coordinates with the PNG dimensions for higher resolutions.

### Match a region to a face

In Code Mode, display the vanilla preview, the numbered texture and the matching model.

```js
const result = await tools.find_game_asset({
  action: "entity_model",
  key: "minecraft:cat#main",
  texture: "entity/cat/tabby",
});
text(result.message);
for (const guide of [result.image, result.uvMap, result.uvModel]) {
  if (guide) image(guide);
}
```

Match the color and number on the model to the same region on the texture.
The flat guide shows all UV regions. By default, the numbered model uses the selected texture's transparency.
Look through openings in the outer layer to identify the parts underneath.
Faces with the same `region` number use the same rectangle, even when their directions differ.
Small or hidden faces can lack a visible number. The summary lists the number for each face.
Set `preview: false` to skip all three images.

### Read transparency and geometry

The summary counts source pixels within each face's UV rectangle, including pixels behind other parts.
For example, `transparent 12/64` means that 12 of 64 pixels have zero alpha.
If any pixels have alpha from 1 through 254, the summary lists their count separately as `partial`.
The static preview skips pixels with alpha below 128 and draws the others as solid.
The counts describe the PNG. The viewing angle and other parts determine which pixels you see.

In Code Mode, each face in `result.parts[].faces` has `alpha.transparent`, `alpha.partial` and `alpha.total`.
These counts also apply to text-only queries. A face with no pixels inside the texture has a total of zero.

To see the shape of transparent parts, set `uvGuide` to `geometry`.
Only the numbered model changes. The vanilla preview, UV map, counts and pixel directions stay the same.

`find_game_asset`

```json
{"action":"entity_model","key":"minecraft:cat#main","texture":"entity/cat/tabby","uvGuide":"geometry"}
```

### Read pixel directions

On the texture, U increases to the right and V increases downwards.
On the model, read `right` and `down` from the named view of the face.
A quarter turn swaps the axes. A mirror can reverse the order of the pixels.

For example, consider a face with `top/bottom U=36/30` and `left/right V=20/29`.
Its paintable pixels run from V20 to V28 across the face and from U35 to U30 down the face.
For a gradient from top to bottom, start at U35 and finish at U30.
Both ends of each pixel range are inclusive.

## Preview a local skin

Here `<draft>` is the name of a PNG in the current mod's `.preview` directory.
The default preview has four views. A part name or path with a cube index can focus the view.

`preview_model`

```json
{"entity":"minecraft:cat","input":".preview/<draft>.png","view":"perspective","focus":"head"}
```

An entity card with `entity` shows the current model preview and the flat texture.

`render_art_card`

```json
{"id":"tabby","kind":"entity","entity":"minecraft:cat","input":".preview/<draft>.png","name":"Tabby"}
```

The static preview shows one model layer. The game controls animation, visibility, dye colors and additional layers.
The first lookup uses the installed client, its libraries, Java 21 and local client mappings.
The tool caches model geometry outside the mod. It does not launch the game or download files.
If the local model is unavailable, flat previews and cards still work.

Preserve the pixel regions that the model uses for each face. The same region can cover more than one part.
Keep transparent areas clear. An icon outline can put seams on the model.
A shared vanilla path affects other users of that resource. A separate namespace lets a custom renderer select its own skin.
See [entity artwork](../../.pi/skills/entity-texture/SKILL.md) for feedback and delivery.
