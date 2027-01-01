# Mob behavior in Minecraft Java Edition 1.21.1

## Scope and identity

A change to one pet can use its saved data. A change to an existing species can use a NeoForge event.
An independent species can have its own registered type, attributes, renderer and source of new animals.
A new type can share an existing class. A class check alone can also match the original animal.
See [pets and commands](pets.md), [entity textures](textures.md) and [template entities](../structure/vanilla.md#template-entities).

## Existing interactions

[NeoForge events](../wiki/neoforged/versioned_docs/version-1.21.1/concepts/events.md) expose the player, target and hand for entity interactions.
The event source describes when the game calls each interaction and how cancellation affects later handlers.

`inspect_game_code`

```json
{"action":"search","query":"PlayerInteractEvent.java"}
```

An interaction can involve both hands. Match the intended hand, item, target and player before consuming the interaction.
Apply changes and item costs on the server. Leave unrelated interactions available to the game.

## Movement and targets

`Mob.goalSelector` schedules actions. `Mob.targetSelector` selects targets.
A target alone proves little about pathfinding, attack range or damage.

`inspect_game_api`

```json
{"action":"members","query":"Mob","member":"goal"}
```

For competing goals, compare their priorities, controls and start and stop conditions.
Consider how a mode ends. A running navigation path or an old target can outlive a mode change.
When adding goals to an existing mob, account for entities that leave and rejoin a level.

## Separate entity types

The [Harbor Cat](../../reference/pocket_pet/src/main/java/dev/gameragent/Main.java) registers its own type and item with [deferred registers](../wiki/neoforged/versioned_docs/version-1.21.1/concepts/registries.md).
`EntityAttributeCreationEvent` supplies attributes for the new type.
The [client entry](../../reference/pocket_pet/src/main/java/dev/gameragent/PetRenderer.java) registers its renderer on the client.
For wild populations, compare [biome modifiers](../wiki/neoforged/versioned_docs/version-1.21.1/worldgen/biomemodifier.md) and the species' spawn conditions.

A summon command can show that registration works. Survival access depends on the actual acquisition method.
In a [client check](../behavior-checks.md), observe the actor, target, movement and any health change over time.
A simulated second identity can test a server permission check. It cannot show a second client's view.

## Spawn eggs

In Java Edition 1.21.1, a spawn egg is an item with its own model.
The mob renderer draws the creature. The item model draws the egg in the inventory.

For [Pond Duck](../../reference/INDEX.md#pond-duck), the entity ID is `pond_duck:duck` and the item ID is `pond_duck:duck_spawn_egg`.

| Part | Example |
| --- | --- |
| [Registration](../../reference/pond_duck/src/main/java/dev/gameragent/Main.java) | `DeferredSpawnEggItem` takes the entity type, two tint colors and item properties. The creative tab event adds the item to Spawn Eggs. |
| [Item model](../../reference/pond_duck/src/main/resources/assets/pond_duck/models/item/duck_spawn_egg.json) | `assets/pond_duck/models/item/duck_spawn_egg.json` uses the item ID. Its parent is `minecraft:item/template_spawn_egg`. The template supplies the textures. |
| [English](../../reference/pond_duck/src/main/resources/assets/pond_duck/lang/en_us.json) and [Chinese](../../reference/pond_duck/src/main/resources/assets/pond_duck/lang/zh_cn.json) | `item.pond_duck.duck_spawn_egg` names the egg. `entity.pond_duck.duck` names the mob. |

For a vanilla example, `inspect_game_data` can read the cow spawn egg model.

```json
{"action":"read","query":"assets/minecraft/models/item/cow_spawn_egg.json"}
```

The item can spawn the mob even if the egg model is missing.
In a client check, the inventory icon and the result of using the egg are separate observations.
