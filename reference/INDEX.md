# Worked examples

Minecraft Java Edition 1.21.1 · [Buildings](#buildings) · [Static models](#static-models) · [Face directions](#face-directions) · [Pond Duck](#pond-duck) · [Peppermint icon](#peppermint-icon) · [Mod sources](#mod-sources)

## Buildings

The [waystation](structure/waystation/build.mjs) shows how one template can appear naturally in new chunks.
See its [generation rules and build commands](../docs/structure/vanilla.md#natural-generation), [chest rewards](structure/waystation/data/waystation/loot_table/chests/supplies.json) and [optional client test](structure/waystation/Behavior.java).

| Example | What to look for | Source |
| --- | --- | --- |
| [Hillside villa](previews/hillside-villa.png) · 42 × 20 × 30 | Section 2 cuts a path into the slope. Section 3 builds the pool. Sections 4–7 connect two offset floors. | [Recipe](structure/hillside-villa.mjs) |
| [Island lighthouse](previews/island-lighthouse.png) · 73 × 64 × 73 | `terrainHeightAt` shapes the coast. `pathDist` measures distance from the path. `towerRadius` tapers the tower. | [Recipe](structure/island-lighthouse.mjs) |
| Celestial Forge · 200 × 190 × 200 | `makeAnvil` uses local coordinates. `toWorld` locates the beam. `placeOnTerrain` positions repeated posts on the plaza heightmap. | [Recipe](structure/celestial-forge.mjs) |

The villa and lighthouse calculate their own terrain. The forge shows the [composition](../docs/structure/composition.md) and [terrain](../docs/structure/terrain.md) APIs.
The [waystation slope](structure/waystation/slope.mjs) exports a preview snapshot and calculates the starting position.
See [simulated sites](../docs/structure/terrain.md#simulated-sites) for a rotated shop and its entrance route.
Dimensions follow X, Y, Z. For the lighthouse and forge, see [placement beyond 48 blocks](../docs/structure/placement.md#placement).

This command runs the villa recipe from the workspace root. It writes the NBT and summary in the bound mod.

```sh
node tools/structure/run-build.mjs "reference/structure/hillside-villa.mjs" --out-dir "your_mods/<mod_directory_name>/structures"
```

For edits, copy the recipe into the bound mod and run that copy. See the [recipe API](../docs/structure/recipe-api.md) for export options.

## Static models

These examples contain artwork only. Each model uses local PNGs under its own resource namespace.

### Retro camera

[Preview](previews/retro-camera.png) · [Model JSON](retro-camera/src/main/resources/assets/retro_camera/models/block/retro_camera.json) · [Textures](retro-camera/src/main/resources/assets/retro_camera/textures/block/) · [Generator](retro-camera/generate-camera.mjs)

`lensDisc` builds the lens in layers. `globalFaceUV` maps the glass across multiple parts.
The generator writes the 108-element model and 16 textures beside the script under `src/main/resources/`.
To reproduce the camera, copy the generator into an empty mod directory. A repeat run overwrites those assets.

```sh
node "your_mods/<mod_directory_name>/generate-camera.mjs"
```

### Mint candy machine

[Preview](previews/mint-candy-machine.png) · [Model JSON](mint-candy-machine/src/main/resources/assets/mint_candy_machine/models/block/mint_candy_machine.json) · [Textures](mint-candy-machine/src/main/resources/assets/mint_candy_machine/textures/block/)

`Jar_Glass` surrounds `Candy_Pile` and `Candy_Heap`. The model uses seven elements and eight textures.
The [block states](mint-candy-machine/src/main/resources/assets/mint_candy_machine/blockstates/mint_candy_machine.json) rotate the model for four directions.
The [item model](mint-candy-machine/src/main/resources/assets/mint_candy_machine/models/item/mint_candy_machine.json) reuses the geometry and sets the inventory view.

For a [local preview](../docs/art/models.md#local-preview) of either model, keep its model and textures together under the same namespace in the bound mod.

## Face directions

[Six views](face-directions/faces.png) · [Generator](face-directions/build.mjs) · [Pixel order](../docs/entities/models.md#face-directions)

Each view shows the face name and its outward axis. The white corner marks the first pixel.
Each edge has the color of the adjacent face. The labels use `createModel` coordinates.
The generator writes `faces.bbmodel` and `faces.png` to the chosen directory.
For example, in a project named `pond_duck`, run this command from the workspace root.

```sh
node reference/face-directions/build.mjs your_mods/pond_duck/.preview/directions
```

## Pond Duck

Pond Duck — Editable model, painted faces, bones, animation clips and a creative spawn egg.

[Rest pose](pond_duck/art/rest.png) · [Walk cycle](pond_duck/art/walk.png) · [Blockbench source](pond_duck/art/duck.bbmodel) · [Generator](pond_duck/art/build.mjs)

The script uses [face painting](../docs/entities/models.md#face-painting) and automatic UV placement.
The [pose example](pond_duck/art/measure.mjs) measures the lowest point of a moving leg.
Run it from the workspace root. Optionally append an earlier source path to compare both drafts at the same times.

```sh
node reference/pond_duck/art/measure.mjs reference/pond_duck/art/duck.bbmodel walk left_leg
```

See [pose measurements and comparisons](../docs/entities/models.md#measure-and-compare-poses) and [vanilla bones](../docs/entities/models.md#vanilla-bones).

The [entity](pond_duck/src/main/java/dev/gameragent/Main.java) and [renderer](pond_duck/src/main/java/dev/gameragent/DuckRenderer.java) connect the clips to behavior.
The [spawn egg](../docs/entities/behavior.md#spawn-eggs) has its own [item model](pond_duck/src/main/resources/assets/pond_duck/models/item/duck_spawn_egg.json) and [localized name](pond_duck/src/main/resources/assets/pond_duck/lang/en_us.json).

For a blank example project in a bound directory named `pond_duck`, run the following command from the workspace root.

```sh
node tools/mod-dev/run.ts init pond_duck blank pond_duck
```

Copy `reference/pond_duck/art/` and `reference/pond_duck/src/` into `your_mods/pond_duck/`.
Replace the placeholder Java class and manifest. Keep the generated build files.
The included model is ready to export. Running the generator again writes a new draft, so preserve any manual edits first.

```sh
node tools/entity-model/export.ts your_mods/pond_duck/art/duck.bbmodel --id pond_duck:duck --class dev.gameragent.DuckModel
node tools/mod-dev/run.ts build pond_duck --offline
```

In Creative mode, find Pond Duck Spawn Egg in the Spawn Eggs tab and use it on open ground.
With command permissions, `/summon pond_duck:duck` also creates a duck.
Watch the duck rest and walk. Use an empty hand on the duck to see the dip.

## Peppermint icon

[Original 16 × 16 PNG](mint-candy-machine/src/main/resources/assets/mint_candy_machine/textures/item/peppermint_candy.png) · [Enlarged preview](previews/peppermint.png)

The mint and white bands form the spiral. Transparent corners keep the outline round.
The loose candy has its own icon. The candy inside the jar uses a [separate texture](mint-candy-machine/src/main/resources/assets/mint_candy_machine/textures/block/machine_candy.png).

## Mod sources

- [Poppy Glow](../docs/mixins.md) injects into `Cow.mobInteract` and preserves normal milking. See the [NeoForge declaration](poppy_glow/src/main/resources/META-INF/neoforge.mods.toml), [Mixin configuration](poppy_glow/src/main/resources/poppy_glow.mixins.json), [handler](poppy_glow/src/main/java/dev/gameragent/poppyglow/mixin/CowMixin.java) and [client check](poppy_glow/Behavior.java).

- [Resident merchant](resident_merchant/src/main/java/dev/gameragent/Miller.java) extends the wandering trader with a custom offer, saved stock and daily restocking. See [setup](../docs/entities/trading.md#resident-merchant) and the [client check](resident_merchant/Behavior.java).

- [Waystation merchant](waystation_merchant/build.mjs) gives one villager a fixed offer at a generated site. See [trading and setup](../docs/entities/trading.md#waystation-merchant), [NPC interactions](../docs/entities/npc.md) and the [client check](waystation_merchant/Behavior.java).

- [Harbor Cat](pocket_pet/src/main/java/dev/gameragent/Main.java) demonstrates a separate pet type with the vanilla cat model and a craftable [spawn egg](pocket_pet/src/main/resources/assets/pocket_pet/models/item/harbor_cat_spawn_egg.json). See [build and play](../docs/entities/pets.md#harbor-cat).

- [Hello Pi](hello-pi/src/main/java/dev/gameragent/hellopi/HelloPi.java) adds a clock to the title screen.
- [Waystation Lamp](pi-lamp/src/main/java/dev/gameragent/lamp/PiLamp.java) links an empty-hand interaction to [block states](pi-lamp/src/main/resources/assets/pi_lamp/blockstates/waystation_lamp.json), [crafting](pi-lamp/src/main/resources/data/pi_lamp/recipe/waystation_lamp.json) and [drops](pi-lamp/src/main/resources/data/pi_lamp/loot_table/blocks/waystation_lamp.json).
