# Event tasks

Links identify the source type. Nested event names identify the specific phase.

## Damage, armor and healing

- [DamageContainer](../neoforge/common/damagesource/DamageContainer.md) — Compare the full sequence from invulnerability checks through shields, armor, magic, absorption and health loss.

- [LivingIncomingDamageEvent](../neoforge/event/entity/living/LivingIncomingDamageEvent.md) — Change incoming damage after invulnerability checks and before mitigation. Add reduction modifiers to alter a specific reduction.
- [LivingDamageEvent.Pre](../neoforge/event/entity/living/LivingDamageEvent.md) — Change health damage after armor and potion modifiers. Absorption is handled after this event.
- [LivingDamageEvent.Post](../neoforge/event/entity/living/LivingDamageEvent.md) — Read final health loss and recorded reductions after armor durability and absorption have been consumed.
- [ArmorHurtEvent](../neoforge/event/entity/living/ArmorHurtEvent.md) — Change durability damage per equipment slot. Empty slots are unaffected.
- [LivingShieldBlockEvent](../neoforge/event/entity/living/LivingShieldBlockEvent.md) — Adjust shield blocking when vanilla checks whether the entity is blocking.
- [LivingHealEvent](../neoforge/event/entity/living/LivingHealEvent.md) — Change the amount of healing when an entity is set to be healed.
- [LivingDropsEvent](../neoforge/event/entity/living/LivingDropsEvent.md) — Change the items dropped by an entity on death.
- [LivingExperienceDropEvent](../neoforge/event/entity/living/LivingExperienceDropEvent.md) — Change or prevent experience drops on death.

## Targeting, spawning and mob behavior

- [LivingChangeTargetEvent](../neoforge/event/entity/living/LivingChangeTargetEvent.md) — Replace the proposed target or cancel to retain the current target. Cancellation prevents the later target event.
- [FinalizeSpawnEvent](../neoforge/event/entity/living/FinalizeSpawnEvent.md) — Control mob initialization before Mob.finalizeSpawn.
- [LivingConversionEvent.Pre](../neoforge/event/entity/living/LivingConversionEvent.md) — Handle an entity before conversion to another entity.
- [RegisterSpawnPlacementsEvent](../neoforge/event/entity/RegisterSpawnPlacementsEvent.md) — Register or modify spawn predicates for entity types.
- [EntityMobGriefingEvent](../neoforge/event/entity/EntityMobGriefingEvent.md) — Control whether mob griefing is allowed.
- [EntityJoinLevelEvent](../neoforge/event/entity/EntityJoinLevelEvent.md) — Handle an entity joining a level on either side. World interactions can deadlock before the chunk finishes loading.
- [AnimalTameEvent](../neoforge/event/entity/living/AnimalTameEvent.md) — Check the animal and tamer. Cancellation prevents taming. Custom animals must fire the event themselves.
- [EntityTickEvent.Pre](../neoforge/event/tick/EntityTickEvent.md) — Run before each entity works on either logical side.
- [EntityTickEvent.Post](../neoforge/event/tick/EntityTickEvent.md) — Run after the entity tick. Canceling the pre-event skips this phase.
- [EntityTravelToDimensionEvent](../neoforge/event/entity/EntityTravelToDimensionEvent.md) — Intercept an entity before dimension travel.

## Player interactions and progression

- [PlayerInteractEvent.EntityInteractSpecific](../neoforge/event/entity/player/PlayerInteractEvent.md) — Handle a right click at a known position on an entity.
- [PlayerInteractEvent.EntityInteract](../neoforge/event/entity/player/PlayerInteractEvent.md) — Handle general entity interaction after the specific interaction does not succeed.
- [PlayerInteractEvent.RightClickBlock](../neoforge/event/entity/player/PlayerInteractEvent.md) — Control block and item use separately with the use flags.
- [PlayerInteractEvent.RightClickItem](../neoforge/event/entity/player/PlayerInteractEvent.md) — Handle item use when targeting neither a block nor an entity.
- [PlayerInteractEvent.RightClickEmpty](../neoforge/event/entity/player/PlayerInteractEvent.md) — Detect an empty-hand right click in air on the client. Notify the server separately if needed.
- [PlayerInteractEvent.LeftClickBlock](../neoforge/event/entity/player/PlayerInteractEvent.md) — Distinguish start, stop, abort and client hold actions when mining.
- [PlayerEvent.BreakSpeed](../neoforge/event/entity/player/PlayerEvent.md) — Change block digging speed for a player.
- [PlayerEvent.HarvestCheck](../neoforge/event/entity/player/PlayerEvent.md) — Change whether a player has the correct tool for drops.
- [PlayerEvent.Clone](../neoforge/event/entity/player/PlayerEvent.md) — Handle player data when a player is cloned for respawn.
- [PlayerRespawnPositionEvent](../neoforge/event/entity/player/PlayerRespawnPositionEvent.md) — Choose the respawn position before the server respawns a player.
- [PlayerXpEvent.XpChange](../neoforge/event/entity/player/PlayerXpEvent.md) — Change experience points granted to a player.
- [ItemTossEvent](../neoforge/event/entity/item/ItemTossEvent.md) — Handle items tossed with the drop key or outside the inventory.

## Blocks, chunks and world

- [BlockEvent.BreakEvent](../neoforge/event/level/BlockEvent.md) — Intercept a player attempting to break a block on the server.
- [BlockEvent.EntityPlaceEvent](../neoforge/event/level/BlockEvent.md) — Handle a single block placement.
- [BlockEvent.EntityMultiPlaceEvent](../neoforge/event/level/BlockEvent.md) — Handle a placement that creates multiple blocks.
- [BlockDropsEvent](../neoforge/event/level/BlockDropsEvent.md) — Change determined block drops before they enter the world.
- [BlockEvent.BlockToolModificationEvent](../neoforge/event/level/BlockEvent.md) — Handle a tool changing a block state.
- [ExplosionEvent.Start](../neoforge/event/level/ExplosionEvent.md) — Intercept an explosion before it occurs.
- [ExplosionEvent.Detonate](../neoforge/event/level/ExplosionEvent.md) — Change affected blocks and entities after the explosion calculates them.
- [ChunkDataEvent.Load](../neoforge/event/level/ChunkDataEvent.md) — Read chunk data during loading.
- [ChunkDataEvent.Save](../neoforge/event/level/ChunkDataEvent.md) — Write chunk data during saving.
- [ChunkEvent.Load](../neoforge/event/level/ChunkEvent.md) — Handle a chunk loading into the level.
- [LevelEvent.Load](../neoforge/event/level/LevelEvent.md) — Handle a level loading.
- [LevelEvent.Unload](../neoforge/event/level/LevelEvent.md) — Handle a level unloading during shutdown or when the client changes levels or servers.
- [LevelEvent.PotentialSpawns](../neoforge/event/level/LevelEvent.md) — Modify possible entity spawns at a location.
- [PistonEvent.Pre](../neoforge/event/level/PistonEvent.md) — Handle piston movement before block states change.
- [CropGrowEvent.Pre](../neoforge/event/level/block/CropGrowEvent.md) — Control a growing block's random-tick growth attempt.
- [CropGrowEvent.Post](../neoforge/event/level/block/CropGrowEvent.md) — Observe successful growth.
- [CreateFluidSourceEvent](../neoforge/event/level/block/CreateFluidSourceEvent.md) — Control whether nearby blocks can create a fluid source.

## Reload, registration and server lifecycle

- [AddReloadListenerEvent](../neoforge/event/AddReloadListenerEvent.md) — Add a listener to the server resource reload.
- [OnDatapackSyncEvent](../neoforge/event/OnDatapackSyncEvent.md) — Handle player join or reload before tags and recipes reach clients.
- [TagsUpdatedEvent](../neoforge/event/TagsUpdatedEvent.md) — Handle tag updates on the server or client.
- [RegisterCommandsEvent](../neoforge/event/RegisterCommandsEvent.md) — Register commands when server resources are rebuilt.
- [ModifyDefaultComponentsEvent](../neoforge/event/ModifyDefaultComponentsEvent.md) — Modify default item components.
- [BuildCreativeModeTabContentsEvent](../neoforge/event/BuildCreativeModeTabContentsEvent.md) — Populate a specific creative mode tab.
- [CommandEvent](../neoforge/event/CommandEvent.md) — Handle a parsed command before execution.
- [ServerAboutToStartEvent](../neoforge/event/server/ServerAboutToStartEvent.md) — Handle the server before loading begins.
- [ServerStartedEvent](../neoforge/event/server/ServerStartedEvent.md) — Handle the server when it is ready to play.
- [ServerStoppingEvent](../neoforge/event/server/ServerStoppingEvent.md) — Handle orderly shutdown before the server stops.
- [ServerTickEvent.Post](../neoforge/event/tick/ServerTickEvent.md) — Run work after each server tick.

## Other gameplay events

- [PotionBrewEvent.Pre](../neoforge/event/brewing/PotionBrewEvent.md) — Handle brewing before vanilla brewing takes place.
- [EnchantmentLevelSetEvent](../neoforge/event/enchanting/EnchantmentLevelSetEvent.md) — Change the level offered for an enchanting table option.
- [FurnaceFuelBurnTimeEvent](../neoforge/event/furnace/FurnaceFuelBurnTimeEvent.md) — Change the fuel value of an item stack.
- [VillagerTradesEvent](../neoforge/event/village/VillagerTradesEvent.md) — Modify villager trades during reload.
- [WandererTradesEvent](../neoforge/event/village/WandererTradesEvent.md) — Modify wandering trader trades during reload.
