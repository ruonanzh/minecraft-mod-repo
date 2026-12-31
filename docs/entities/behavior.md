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
