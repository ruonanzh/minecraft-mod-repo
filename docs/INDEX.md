# Minecraft Java Edition mod references

The 63 developer guides cover Minecraft Java Edition 1.21–1.21.1.
The [workspace manifest](../mod-repo.json) pins the exact game, NeoForge and Java versions.
[NeoForge API Wiki](api/INDEX.md) — Find events and other APIs by task. Compare when they run, what they change and their limits.
Check Java signatures with [`inspect_game_api`](../.pi/extensions/inspect-game-api.ts).
Read NeoForge source or inspect [method bytecode](method-bytecode.md) with [`inspect_game_code`](../.pi/extensions/inspect-game-code.ts).
[Local Java queries](method-bytecode.md#local-java-queries) — Batch inspection with `javap`, bytecode filters with `rg`, class paths and NeoForge source.
Use [`inspect_game_data`](../.pi/extensions/inspect-game-data.ts) for resources, translations and block properties.

[NeoForge Documentation at 4c781b98](https://github.com/neoforged/Documentation/tree/4c781b98d92255a88afce8d311516d8e7a83a4db) · [License](wiki/neoforged/LICENSE)

Links starting with `/` inside upstream pages still refer to the official site.
To find a local page, search this index by English topic, API name or filename.

[Blocks and items](#blocks-and-items) · [Recipes and tags](#recipes-and-tags) · [Loot and drops](#loot-and-drops) · [Textures and models](#textures-and-models)

[Resource packs and localization](#resource-packs-and-localization) · [World generation and gameplay](#world-generation-and-gameplay) · [Inventories and screens](#inventories-and-screens) · [Events and registries](#events-and-registries)

[Data storage](#data-storage) · [Networking](#networking) · [Setup and testing](#setup-and-testing) · [Toolchain guides](#toolchain-guides) · [Player guides](#player-guides)

## Workspace

- [Mob behavior](entities/behavior.md) — Existing mobs, new entity types, attributes, AI goals, targeting and client renderers.
- [Spawn eggs](entities/behavior.md#spawn-eggs) — Item registration, creative tab, inventory model, tint colors and translations. See [Pond Duck](../reference/INDEX.md#pond-duck).
- [Pets](entities/pets.md) — Taming, ownership, commands, follow and stay behavior, interactions and saved state. See the [pet example](../reference/INDEX.md#mod-sources).
- [NPC interactions and rewards](entities/npc.md) — Individual identity, dialogue, player progress, repeat visits and saved rewards.
- [Trading](entities/trading.md) — Villagers, wandering traders, prices, the [waystation merchant](entities/trading.md#waystation-merchant) and a [resident merchant](entities/trading.md#resident-merchant) with daily restocking.
- [Entity textures](entities/textures.md) — Mob skins, model layers, shared face UVs, pixel directions, transparency, numbered guides, default poses and [entity artwork](../.pi/skills/entity-texture/SKILL.md).
- [Entity models and animations](entities/models.md) — Blockbench sources, bones, [vanilla attachments](entities/models.md#vanilla-attachments), box UVs, [face painting](entities/models.md#face-painting), motion previews, [playback and pose comments](entities/models.md#playback-and-pose-comments), Java export and NeoForge animation clips. See [entity-model](../.pi/skills/entity-model/SKILL.md) and the [pond duck example](../reference/INDEX.md#pond-duck).
- [Face directions](entities/models.md#face-directions) — Local axes, pixel order and a [color guide](../reference/face-directions/faces.png) for all six cube faces.
- [Vanilla bones](entities/models.md#vanilla-bones) — Parent paths, attachment points, local pivots and initial rotations.
- [Measure and compare poses](entities/models.md#measure-and-compare-poses) — `poseBounds`, ground height, fixed camera comparisons and a [runnable example](../reference/pond_duck/art/measure.mjs).

- [Building recipes](structure/recipe-api.md) · [Structure API](structure/structure.md) · [Import and placement](structure/placement.md) — Generate structure NBT from blocks. See [minecraft-builder-skill](../.pi/skills/minecraft-builder-skill/SKILL.md) for previews and 3D cards.
- [Vanilla templates and natural generation](structure/vanilla.md) covers template searches, NBT extraction, palettes, biome selection, chest rewards and a [generated site test](structure/vanilla.md#check-a-generated-building). See [world-generation](../.pi/skills/world-generation/SKILL.md) for naturally generated structures.
- [Composition](structure/composition.md) covers local coordinates and repeated parts. [Terrain](structure/terrain.md) covers heightmaps, level sites and foundations.
- [Simulated sites](structure/terrain.md#simulated-sites) cover slope previews, starting height, rotated entrances and route checks without a save.
- [Local worlds and site previews](structure/world.md) covers `inspect_world`, terrain snapshots, interactive placement cards and `import_structure` for new world copies.
- `inspect_game_data` with `block_states` lists vanilla block properties, allowed values and defaults by ID. `inspect_structure` reads material counts, block positions and slices from NBT. It also estimates [walking routes](structure/reachability.md).

- [Runtime dependencies](runtime-dependencies.md) — Prepare one NeoForge installation, compilation tools and ModLens. Find download sources, local cache paths and recovery actions.
- [Project commands](project-commands.md) — Initialize, build and test a project. Run isolated client checks and migrate older tests.
- [Behavior checks](behavior-checks.md) — Optional client tests with `Behavior.java`. Check inventory and table crafting, remainders, ModLens input limits, timing and screenshots.
- [Page workflow](../.pi/skills/mod-page/SKILL.md)
- [Worked examples](../reference/INDEX.md) — Buildings, static models, item icons and mod sources.
- [Minimal Mixin mod](mixins.md) — NeoForge `[[mixins]]`, JSON configuration, `@Inject` at `HEAD`, conditional return values and a client check.
- [Hello Pi](../reference/hello-pi/src/main/java/dev/gameragent/hellopi/HelloPi.java) — Toggle a clock from the title screen.
- [Waystation Lamp](../reference/pi-lamp/src/main/java/dev/gameragent/lamp/PiLamp.java) — Toggle a lamp with an empty hand.
- [Lamp manifest](../reference/pi-lamp/src/main/resources/META-INF/neoforge.mods.toml) · [Block states](../reference/pi-lamp/src/main/resources/assets/pi_lamp/blockstates/waystation_lamp.json) · [Crafting recipe](../reference/pi-lamp/src/main/resources/data/pi_lamp/recipe/waystation_lamp.json)

## Blocks and items

- [Blocks](wiki/neoforged/versioned_docs/version-1.21.1/blocks/index.md) — Register blocks and `BlockItem` forms and configure `lightLevel` (0–15), placement, mining, drops and random ticks.
- [Block States](wiki/neoforged/versioned_docs/version-1.21.1/blocks/states.md) — Model facing or growth stages with `BlockState` properties and `Level#setBlock` update flags.
- [Block Entities](wiki/neoforged/versioned_docs/version-1.21.1/blockentities/index.md) — Register a `BlockEntityType`, persist NBT, schedule ticks and synchronize updates with clients.
- [Items](wiki/neoforged/versioned_docs/version-1.21.1/items/index.md) — Register items and food, manage mutable `ItemStack` values and populate creative tabs.
- [Right-Click Interactions](wiki/neoforged/versioned_docs/version-1.21.1/items/interactionpipeline.md) — Trace possible right-click results for the main hand across `IItemExtension#onItemUseFirst`, `Block#useItemOn`, `Block#useWithoutItem`, `Item#useOn` and `Item#use` to determine offhand fallback.
- [Data Components](wiki/neoforged/versioned_docs/version-1.21.1/items/datacomponents.md) — Register `DataComponentType`, set item defaults, persist and synchronize per-stack values and apply `DataComponentPatch` changes.
- [Tools and Armor](wiki/neoforged/versioned_docs/version-1.21.1/items/tools.md) — Define tool tiers, mining tags, `ItemAbility` actions, armor materials and textures.
- [Mob Effects and Potions](wiki/neoforged/versioned_docs/version-1.21.1/items/mobeffects.md) — Create status effects, apply `MobEffectInstance` durations and amplifiers and register potion brewing recipes.

## Recipes and tags

- [Built-in Recipes](wiki/neoforged/versioned_docs/version-1.21.1/resources/server/recipes/builtin.md) — Use JSON and builders for shaped and shapeless crafting, cooking, stonecutting, smithing upgrades and trims.
- [Recipe Ingredients](wiki/neoforged/versioned_docs/version-1.21.1/resources/server/recipes/ingredients.md) — Match items, tags and components with `Ingredient` variants or register a custom `IngredientType`.
- [Recipes](wiki/neoforged/versioned_docs/version-1.21.1/resources/server/recipes/index.md) — Look up matches with `RecipeManager`, register custom `RecipeType` and `RecipeSerializer`, and generate recipes.
- [Registry Tags](wiki/neoforged/versioned_docs/version-1.21.1/resources/server/tags.md) — Merge tag files, test membership with `TagKey` and generate tags using `TagsProvider`.
- [Data Load Conditions](wiki/neoforged/versioned_docs/version-1.21.1/resources/server/conditions.md) — Gate JSON loading with `neoforge:conditions` for installed mods, existing items or empty tags.

## Loot and drops

- [Loot Tables](wiki/neoforged/versioned_docs/version-1.21.1/resources/server/loottables/index.md) — Configure chest rewards, weighted pools, rolls and `LootParams` for block and entity drops.
- [Global Loot Modifiers](wiki/neoforged/versioned_docs/version-1.21.1/resources/server/loottables/glm.md) — Modify existing drops with `LootModifier` or roll an extra table using `neoforge:add_table`.
- [Loot Conditions](wiki/neoforged/versioned_docs/version-1.21.1/resources/server/loottables/lootconditions.md) — Filter drops by chance, tool, enchantment, block state, killer or `neoforge:loot_table_id`.
- [Loot Functions](wiki/neoforged/versioned_docs/version-1.21.1/resources/server/loottables/lootfunctions.md) — Change drop counts, copy components, apply enchantments, smelt items and chain functions with `minecraft:sequence`.
- [Custom Loot Objects](wiki/neoforged/versioned_docs/version-1.21.1/resources/server/loottables/custom.md) — Register custom loot entries, number providers, level values, conditions and functions with `MapCodec`.

## Textures and models

Local art guides

- [Vanilla textures and color changes](art/vanilla-textures.md) covers local search, models, masks, gradients, batch edits and inner outlines.
- [Item icons](art/item-style.md) covers silhouettes, layers, transparency and inventory scale.
- [Block textures](art/block-style.md) covers tiling, seams, face direction and cube previews.
- [Static models](art/models.md) covers model JSON, local textures, UV density, preview angles and editable links.
- [Optional pixel grids](art/pixel-grid.md) covers palette keys, shading, previews and PNG export.

- [Textures](wiki/neoforged/versioned_docs/version-1.21.1/resources/client/textures.md) — Choose PNG dimensions and configure animation frames and timing in texture `.mcmeta` files.
- [Model JSON](wiki/neoforged/versioned_docs/version-1.21.1/resources/client/models/index.md) — Define blockstate variants, model inheritance, textured faces, item overrides, render types and tinting.
- [Model Generation](wiki/neoforged/versioned_docs/version-1.21.1/resources/client/models/datagen.md) — Generate blockstate variants and item models with `BlockStateProvider` and `ItemModelProvider`.
- [Baked Models](wiki/neoforged/versioned_docs/version-1.21.1/resources/client/models/bakedmodel.md) — Customize `getQuads`, perspective transforms and item overrides with `BakedModelWrapper`.
- [Model Loaders](wiki/neoforged/versioned_docs/version-1.21.1/resources/client/models/modelloaders.md) — Load OBJ meshes, composite models and dynamic fluid containers or implement custom geometry loaders.
- [Block Entity Rendering](wiki/neoforged/versioned_docs/version-1.21.1/blockentities/ber.md) — Register `BlockEntityRenderer` for placed blocks and `BlockEntityWithoutLevelRenderer` for item stacks.

## Resource packs and localization

- [Resources and Packs](wiki/neoforged/versioned_docs/version-1.21.1/resources/index.md) — Organize client assets and server data packs with `pack.mcmeta` and generate resources with `GatherDataEvent`.
- [Resource Locations](wiki/neoforged/versioned_docs/version-1.21.1/misc/resourcelocation.md) — Resolve namespaces and paths, model variants with `ModelResourceLocation` and registry entries with `ResourceKey`.
- [Localization](wiki/neoforged/versioned_docs/version-1.21.1/resources/client/i18n.md) — Translate names, formatted `Component` text and mod metadata using translation keys and JSON language files in client assets under `assets/<modid>/lang/`.
- [Particles](wiki/neoforged/versioned_docs/version-1.21.1/resources/client/particles.md) — Register `ParticleType` and `ParticleProvider`, assign sprites and spawn particles on either side.
- [Sounds](wiki/neoforged/versioned_docs/version-1.21.1/resources/client/sounds.md) — Register `SoundEvent`, map OGG files in `sounds.json` and choose playback methods.

## World generation and gameplay

- [Biome Modifiers](wiki/neoforged/versioned_docs/version-1.21.1/worldgen/biomemodifier.md) — Add or remove ores, trees, mob spawns, spawn costs and cave carvers with `BiomeModifier`.
- [Data Maps](wiki/neoforged/versioned_docs/version-1.21.1/resources/server/datamaps/index.md) — Attach reloadable registry data with `DataMapType`, configure syncing, merging and removal.
- [Built-in Data Maps](wiki/neoforged/versioned_docs/version-1.21.1/resources/server/datamaps/builtin.md) — Look up composting, furnace fuels, monster room spawns, oxidation, waxing, parrot imitations, vibration frequencies, villager types and raid gifts.
- [Advancements](wiki/neoforged/versioned_docs/version-1.21.1/resources/server/advancements.md) — Build advancement trees with criteria, rewards, custom `SimpleCriterionTrigger` implementations and data generation.
- [Damage Types and Sources](wiki/neoforged/versioned_docs/version-1.21.1/resources/server/damagetypes.md) — Define `DamageType` scaling and death messages, then apply a `DamageSource` through `Entity#hurt`.
- [Enchantments](wiki/neoforged/versioned_docs/version-1.21.1/resources/server/enchantments/index.md) — Define enchantment costs, levels, compatible items and custom effect components with `ConditionalEffect`.
- [Built-in Enchantment Effects](wiki/neoforged/versioned_docs/version-1.21.1/resources/server/enchantments/builtin.md) — Find effect components for level scaling, attributes, location changes, `minecraft:post_attack` and damage immunity.

## Inventories and screens

- [Containers](wiki/neoforged/versioned_docs/version-1.21.1/inventories/container.md) — Implement sided block inventories with `WorldlyContainer` and access item, mob and player inventories.
- [Capabilities](wiki/neoforged/versioned_docs/version-1.21.1/inventories/capabilities.md) — Expose item, fluid and energy handlers through `RegisterCapabilitiesEvent` and invalidate cached block lookups.
- [Menus](wiki/neoforged/versioned_docs/version-1.21.1/gui/menus.md) — Open `AbstractContainerMenu` views, synchronize slots and implement shift-click transfers with `quickMoveStack`.
- [Screens](wiki/neoforged/versioned_docs/version-1.21.1/gui/screens.md) — Draw textures and text with `GuiGraphics`, handle input and register `AbstractContainerScreen` views.
- [Key Mappings](wiki/neoforged/versioned_docs/version-1.21.1/misc/keymappings.md) — Register keyboard and mouse shortcuts with `KeyMapping`, modifiers, conflict contexts and GUI handlers.

## Events and registries

- [Events](wiki/neoforged/versioned_docs/version-1.21.1/concepts/events.md) — Choose game or mod buses, register `@SubscribeEvent` handlers and control priority and cancellation.
- [Registries](wiki/neoforged/versioned_docs/version-1.21.1/concepts/registries.md) — Register entries with `DeferredRegister`, query registries, create custom registries and generate datapack entries.
- [Client and Server Sides](wiki/neoforged/versioned_docs/version-1.21.1/concepts/sides.md) — Use `Level#isClientSide()` for gameplay and `FMLEnvironment.dist` for physical client or server checks.
- [Access Transformers](wiki/neoforged/versioned_docs/version-1.21.1/advanced/accesstransformers.md) — Widen class and member visibility or change `final` flags in `accesstransformer.cfg`.
- [Extensible Enums](wiki/neoforged/versioned_docs/version-1.21.1/advanced/extensibleenums.md) — Add `IExtensibleEnum` constants through JSON constructor parameters and retrieve them with `EnumProxy`.

## Data storage

- [Data Attachments](wiki/neoforged/versioned_docs/version-1.21.1/datastorage/attachments.md) — Attach `AttachmentType` data to entities, block entities and chunks, including player death persistence.
- [Saved Data](wiki/neoforged/versioned_docs/version-1.21.1/datastorage/saveddata.md) — Persist dimension or world data with `SavedData`, `computeIfAbsent` and `setDirty`.
- [Named Binary Tag](wiki/neoforged/versioned_docs/version-1.21.1/datastorage/nbt.md) — Read and write typed NBT values with `CompoundTag` and `ListTag`, checking missing keys.
- [Codecs](wiki/neoforged/versioned_docs/version-1.21.1/datastorage/codecs.md) — Convert JSON and NBT with `DynamicOps`, build record codecs and handle `DataResult` errors.

## Networking

- [Networking Overview](wiki/neoforged/versioned_docs/version-1.21.1/networking/index.md) — Synchronize world changes and report player input through messages registered with `RegisterPayloadHandlersEvent`.
- [Custom Payloads](wiki/neoforged/versioned_docs/version-1.21.1/networking/payload.md) — Register `CustomPacketPayload` handlers, choose execution threads and target recipients with `PacketDistributor`.
- [Stream Codecs](wiki/neoforged/versioned_docs/version-1.21.1/networking/streamcodecs.md) — Encode packet fields with `ByteBufCodecs` and compose `StreamCodec` instances for collections and registry objects.
- [Entity Synchronization](wiki/neoforged/versioned_docs/version-1.21.1/networking/entities.md) — Send initial data with `IEntityWithComplexSpawn` and synchronize changing fields through `SynchedEntityData`.
- [Login Configuration Tasks](wiki/neoforged/versioned_docs/version-1.21.1/networking/configuration-tasks.md) — Register `ICustomConfigurationTask` before players join and acknowledge completion to prevent stalled logins.

## Setup and testing

- [NeoForge Setup](wiki/neoforged/versioned_docs/version-1.21.1/gettingstarted/index.md) — Set up Gradle, inspect Minecraft sources, build a JAR and test dedicated servers.
- [Mod Files](wiki/neoforged/versioned_docs/version-1.21.1/gettingstarted/modfiles.md) — Configure mod IDs, metadata, dependencies and mixins in `neoforge.mods.toml` and define `@Mod` entrypoints.
- [Mod Structure](wiki/neoforged/versioned_docs/version-1.21.1/gettingstarted/structuring.md) — Organize Java packages by feature or side and choose consistent class names.
- [Versioning](wiki/neoforged/versioned_docs/version-1.21.1/gettingstarted/versioning.md) — Interpret Minecraft snapshots and NeoForge releases, choose mod versions and account for Maven ordering.
- [Mod Configuration](wiki/neoforged/versioned_docs/version-1.21.1/misc/config.md) — Define settings with `ModConfigSpec`, register config types, handle reloads and build configuration screens.
- [Mod Update Checker](wiki/neoforged/versioned_docs/version-1.21.1/misc/updatechecker.md) — Configure `updateJSONURL`, publish recommended and latest versions and query update status.
- [Game Tests](wiki/neoforged/versioned_docs/version-1.21.1/misc/gametest.md) — Upstream reference for structure tests and `GameTestHelper` assertions. Workspace tests use the isolated client.
- [Debug Profiler](wiki/neoforged/versioned_docs/version-1.21.1/misc/debugprofiler.md) — Capture tick timings with `F3+L`, interpret `profiling.txt` and instrument code with `ProfilerFiller`.

## Supplementary guides

The nine toolchain and player guides cover multiple versions. Check example versions against the workspace manifest before using them.

### Toolchain guides

- [Mod Dependencies](wiki/neoforged/toolchain/docs/dependencies/index.md) — Resolve mod dependencies from Maven or local JARs using Gradle `flatDir` and classifiers.
- [Jar-in-Jar](wiki/neoforged/toolchain/docs/dependencies/jarinjar.md) — Bundle libraries with `jarJar` and negotiate dependency versions using `prefer` and `strictly`.
- [Non-Minecraft Libraries](wiki/neoforged/toolchain/docs/dependencies/nonmclibs.md) — Add external libraries to the development runtime classpath using the 1.21.8 and earlier instructions.
- [Parchment Mappings](wiki/neoforged/toolchain/docs/parchment.md) — Configure Parchment parameter names and Javadocs in `gradle.properties` or Gradle build scripts.

### Player guides

- [Java Setup](wiki/neoforged/user/docs/index.md) — Check `java -version` and install Java 21 on Windows, macOS or Linux for Minecraft 1.21.1.
- [Client Installation](wiki/neoforged/user/docs/client.md) — Install NeoForge with Minecraft Launcher, add mods, back up worlds and roll back updates.
- [Server Installation](wiki/neoforged/user/docs/server.md) — Run `--installServer`, configure `user_jvm_args.txt` and add mods to a dedicated server.
- [Third-Party Launchers](wiki/neoforged/user/docs/launchers.md) — Compare modpack sources and import support across Prism Launcher, Modrinth, CurseForge and other launchers.
- [Troubleshooting](wiki/neoforged/user/docs/faq.md) — Diagnose Java errors, display failures, lag and faulty mods, and locate `debug.log`.
