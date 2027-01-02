# Entity models and animations

## Existing geometry

An existing renderer can use a different PNG while keeping the original body, bones and motion.
For vanilla model keys, layer roles and shared UVs, see [entity textures](textures.md).
An entity ID and a model layer ID can differ. A baked vanilla preview shows the default pose.
For attachments, check the [vanilla bones](#vanilla-bones) before choosing a parent.

### Vanilla bones

In Code Mode, read the skeleton independently of the numbered skin guides.

```js
const layer = await tools.find_game_asset({
  action: "entity_model", key: "minecraft:cat#main", preview: false
});
if (layer.bones) text(layer.bones.filter(b => b.path.includes("head")));
else text(layer.message);
```

Each entry has a `name`, full `path`, `parent` path, local `pivot`, initial `rotation` and direct cube count `cubes`.
The root path is `/`. Its parent is `null`. A bone with no cubes can still move its children.
Pivot XYZ values are relative to the parent in model units. Positive Y points down. Rotations use XYZ degrees.
The layer describes the initial pose. Check the model and renderer classes for motion, scaling and pose changes.
For an attachment, follow the parent transforms at render time. A static copy of the starting angles cannot follow movement.
The query reads the local client and mappings. A missing default skin still allows the tool to return bones.

### Vanilla attachments

Use the full path from `result.bones` to place a separate model on a vanilla bone.
For example, preview a small accessory on a cat's head. Replace the path with your editable model.

`preview_model`

```json
{
  "input": "art/charm.bbmodel",
  "entity": "minecraft:cat#main",
  "attachTo": "/head",
  "offset": [0, -3, 0],
  "view": "left"
}
```

The attachment keeps its embedded texture. The host uses its default skin or the vanilla resource key in `texture`.
Use `focus: "attachment"` for a close view of the joint. Omit `focus` to judge the size against the entire body.

The model origin in Blockbench corresponds to `[0, 24, 0]` in Java model coordinates.
The preview places this origin at the bone pivot plus the local `offset` in model units. Positive Y points down.
The host bone inherits the initial transforms of its parents. The attachment uses its own local `rotation` in XYZ degrees and uniform `scale`.
These settings affect only the preview. For a matching Java render layer, apply the parent transforms and local offset first.
Then apply the rotation in Z, Y, X order, the scale and the origin correction. Divide model translations by 16 for the pose stack.

The vanilla body stays in its default pose. Animation times and `compare` apply to the attachment.
The preview cannot predict the host's movement, equipment layers or changes made by a game renderer.

## Editable geometry

An editable source can live at `your_mods/<mod_directory_name>/art/<name>.bbmodel`.
The reader supports Blockbench file format `5.0`, `modded_entity`, Flip Y, cubes with box UVs and one embedded PNG.
The format version is inside `meta.format_version`. It can differ from the Blockbench application version.
Keep the original project when editing. A fresh call to `createModel` assigns new UUIDs.
The [static model editor](../art/models.md) handles block and item JSON. Blockbench can edit the entity source.

### Playback and pose comments

Open the same `.bbmodel` from chat or the result page in Pi Desktop.
The viewer reads the embedded PNG and uses the same pose calculations as `preview_model`.
It supports the Blockbench format described above. A vanilla skin alone has no editable animation clips.

Select a clip to play it or move the time slider to a pose. Drag to rotate and scroll to zoom.
Select a bone in the list or click the model. Add a comment to keep the pose and camera view.
Select a comment to return to that pose. Send the comments to the project conversation when ready.
The viewer leaves the source file unchanged. Use the refresh button after the file changes.
For direct changes to bones or keyframes, edit the source in Blockbench and export it again.

### Optional script library

This example runs from the workspace root with Node.js 24. It reads an existing 32 x 32 PNG.
For a script under your mod, adjust its relative imports. Replace `fish_shop` with the mod directory name.
Use a new output path for a draft if the player has edited the current source.

```js
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createModel } from "./tools/entity-model/create.ts";
const art = "your_mods/fish_shop/art";
mkdirSync(art, { recursive: true });
const model = createModel({
  name: "fin", width: 32, height: 32, texture: readFileSync(art + "/fin.png"),
  bones: [
    { name: "body", pivot: [0, 4, 0],
      cubes: [{ from: [-2, 0, -3], to: [2, 6, 3], uv: [0, 0] }] },
    { name: "tail", parent: "body", pivot: [0, 3, 3],
      cubes: [{ from: [-1, 2, 3], to: [1, 4, 8], uv: [0, 14] }] }
  ],
  clips: [{
    name: "wave", length: 1, loop: true,
    tracks: [{ bone: "tail", channel: "rotation",
      keys: [[0, 0, -20, 0], [0.5, 0, 20, 0], [1, 0, -20, 0]] }]
  }]
});
writeFileSync(art + "/fin.bbmodel", JSON.stringify(model));
```

- Author positions in Blockbench space. Feet rest at Y zero. Y increases upward, and the front faces negative Z. A block spans 16 units.
- Each bone has a unique name, an absolute `pivot` and optional `parent`, `rotation` in degrees and `cubes`.
  Minecraft reserves `root` for the outer model part. The exporter lists renamed parts.
- Cube `from` and `to` are absolute corners before rotation. A cube can specify `pivot`, `rotation`, `mirror` and `inflate`.
  A rotated cube receives its own child part. A shared pivot moves several cubes together.
- `uv: [u, v]` locates a box net from the top left. For size `[x, y, z]`, reserve `2 * (x + z)` by `y + z` pixels.
  Omit `uv` to pack the remaining space automatically. Inspect `model.elements[].uv_offset` for the assigned offsets.
  The packer assigns UV regions. Use `fill` and `faces` to paint them or supply a PNG.
- A clip has a positive `length` in seconds. Each track has one bone and one channel, `rotation`, `position` or `scale`.
  Keys use `[seconds, x, y, z, interpolation?]`. Use numbers, degrees for rotations and `[1, 1, 1]` for unchanged scale.
  Interpolation defaults to `linear`. The other supported value is `catmullrom`. Expressions and separate incoming and outgoing values require baking to numeric keys.

### Face painting

`createModel` paints directly into the embedded skin after assigning UVs.
The [pond duck script](../../reference/pond_duck/art/build.mjs) combines face patterns with moving parts and three clips.
See the [complete example](../../reference/INDEX.md#pond-duck) for the editable source, previews and game integration.
The [spawn egg](behavior.md#spawn-eggs) uses a separate item model for its inventory icon.

```js
import { createModel } from "./tools/entity-model/create.ts";
const model = createModel({
  name: "head", width: 16, height: 8,
  palette: { g: "#33836B", k: "#192431", h: "#A0DDB1" },
  bones: [{
    name: "head", pivot: [0, 2, 0],
    cubes: [{
      from: [-2, 0, -2], to: [2, 3, 1], fill: "g",
      faces: { front: ["h..h", "k..k", "...."], bottom: "#EDDEAF" }
    }]
  }]
});
```

- `fill` sets a cube's base color. Each entry in `faces` can be a solid color or an array of pixel rows.
  Solid colors accept a palette key, `#RRGGBB` or `#RRGGBBAA`. Each character in a row is one palette key.
- A dot keeps the fill color. Without a fill, it keeps the supplied PNG pixel or leaves a new pixel transparent.
  A palette entry with alpha `00` clears a pixel. Unpainted regions retain their existing pixels.
- Read each face from the outside, left to right and top to bottom, before bone and cube rotations.
  Face names follow the preview cameras. A mirrored cube keeps the requested face patterns upright.

### Face directions

The [six views](../../reference/face-directions/faces.png) show the same cube from each side.
The white corner marks the first pixel. Each colored border points to the matching face.
The [example script](../../reference/face-directions/build.mjs) paints the labels directly on the cube.

These directions use the local coordinates of an unrotated cube in `createModel`.
The signs identify the edges with higher and lower coordinates, even if the cube is off center.

| Face | Outward axis | Pixels across × rows | First to last column | First to last row |
| --- | --- | --- | --- | --- |
| `front` | −Z | X × Y | +X to −X | +Y to −Y |
| `back` | +Z | X × Y | −X to +X | +Y to −Y |
| `left` | +X | Z × Y | +Z to −Z (back to front) | +Y to −Y |
| `right` | −X | Z × Y | −Z to +Z (front to back) | +Y to −Y |
| `top` | +Y | X × Z | +X to −X | +Z to −Z (back to front) |
| `bottom` | −Y | X × Z | +X to −X | −Z to +Z (front to back) |

For matching markings, write the `right` face from front to back.
Reverse each row for `left`, as in [Pond Duck](../../reference/pond_duck/art/build.mjs).

Sizes are `to - from`. Painted cubes use integer sizes and UV offsets. Pivots and positions can be fractional.
Omit `uv` to avoid overlaps. With shared offsets, later paint can change earlier faces.
To revise a skin, supply a `texture` PNG that matches `width` and `height` and keep the existing UV offsets.
Without `fill` or `faces`, the original PNG passes through unchanged.

## Preview

`preview_model` accepts paths relative to the mod or workspace. Omit motion parameters for the rest pose and clip list.
A given `time` selects one pose in seconds. A sequence uses the same camera and scale throughout.
`frames` accepts 2 to 8 poses. A loop excludes its repeated endpoint. A single play includes the endpoint.
With multiple clips, specify the exact name. `focus` matches part names.
Set `out` to save the same PNG you receive in the result. Omit it to preview without writing a file.
The output path can start at the bound mod or the workspace root. `result.out` gives the saved path from the workspace root.

```js
const result = await tools.preview_model({
  input: "art/fin.bbmodel", animation: "wave", frames: 4, view: "top", focus: "tail",
  out: ".preview/wave.png"
});
text(result.message);
if (result.image) image(result.image);
```

The CLI can save a PNG for the result page. The destination directory must exist.

```sh
node tools/model/preview.ts your_mods/fish_shop/art/fin.bbmodel --animation wave --frames 4 --view top --out your_mods/fish_shop/.preview/wave.png
```

### Measure and compare poses

The [measurement example](../../reference/pond_duck/art/measure.mjs) samples a clip at several times.
For an exact instant, run this code in a Node script at the workspace root.

```js
import { readFileSync } from "node:fs";
import { readModel, samplePose, poseBounds } from "./tools/entity-model/pose.ts";

const model = readModel(JSON.parse(readFileSync("reference/pond_duck/art/duck.bbmodel", "utf8")));
const walk = model.clips.find(c => c.name === "walk");
const pose = samplePose(model, walk, walk.length / 4);
console.log(poseBounds(pose, "left_leg"));
```

`poseBounds(pose, part)` matches an exact bone name or full path, including its descendants. Use `/` for the entire model.
It combines all matching cubes. It returns `undefined` if the selection contains no geometry.
`min`, `max` and `center` describe the axis-aligned box in model XYZ coordinates. `cubes` counts the included cubes.
`groundHeight` measures the lowest point above the model ground plane, `24 - max[1]`. Sixteen units equal one block before renderer scaling.
Box overlap alone cannot establish surface contact. This calculation excludes game logic and terrain.

For a visual comparison in Code Mode, give `compare` the earlier draft and `input` the current draft.

```js
const pair = await tools.preview_model({
  input: "art/duck.bbmodel", compare: ".preview/before.bbmodel",
  animation: "walk", time: 0.2, view: "left", focus: "left_leg"
});
text(pair.message);
if (pair.image) image(pair.image);
```

Both drafts use the same camera, scale, clip name and sample times. The current clip sets the sequence duration.
The earlier pose appears on the left. For sequences, replace `time` with `frames`. The earlier sequence appears above the current one.
Omit the animation options to compare the rest poses.

## Java geometry and NeoForge clips

Run the exporter from the workspace root. The resource namespace is the mod ID.

```sh
node tools/entity-model/export.ts your_mods/fish_shop/art/fin.bbmodel --id fish_shop:fin --class example.client.FinModel
```

| Output under `src/main/` | Role |
|---|---|
| `java/example/client/FinModel.java` | Generated `HierarchicalModel<T>` with a baked root and a pose reset in `setupAnim` |
| `resources/assets/fish_shop/textures/entity/fin.png` | Entity renderer texture |
| `resources/assets/fish_shop/neoforge/animations/entity/fin/wave.json` | Native clip with ID `fish_shop:fin/wave` |

The exporter converts axes and child pivots. It keeps the source intact.
Use `--replace` to update changed outputs after reviewing player edits. A removed clip can leave an old JSON file.
Keep handwritten behavior and animation triggers in separate classes.

### Client integration for 1.21.1

The suggested layer is `new ModelLayerLocation(ResourceLocation.fromNamespaceAndPath("fish_shop", "fin"), "main")`.
In `EntityRenderersEvent.RegisterLayerDefinitions`, use `event.registerLayerDefinition(layer, FinModel::createBodyLayer)`.
Register the entity renderer in `EntityRenderersEvent.RegisterRenderers` on the client.
Pass `context.bakeLayer(layer)` to the model constructor. The renderer uses `fish_shop:textures/entity/fin.png`.

For example, a subclass can play the exported loop in sync with travel.

```java
package example.client;

import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.entity.LivingEntity;
import net.neoforged.neoforge.client.entity.animation.json.AnimationLoader;

public class SwimmingFin<T extends LivingEntity> extends FinModel<T> {
    public SwimmingFin(ModelPart root) { super(root); }

    @Override public void setupAnim(T mob, float swing, float amount,
            float age, float yaw, float pitch) {
        super.setupAnim(mob, swing, amount, age, yaw, pitch);
        var clip = AnimationLoader.INSTANCE.getAnimationHolder(
            ResourceLocation.fromNamespaceAndPath("fish_shop", "fin/wave"));
        animateWalk(clip, swing, amount, 1.0F, 1.0F);
    }
}
```

For time-based motion, keep an `AnimationState` on each entity. Start or stop it as the client observes the relevant state.
Use `animate(state, clip, age)` after the pose reset. The animation holder follows resource reloads.
Gameplay determines when an action occurs. A sampled clip cannot confirm triggers, travel speed or server behavior.
See [entity behavior](behavior.md) and [method queries](../method-bytecode.md).
