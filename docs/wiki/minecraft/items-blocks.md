# Which object handles use?

Checked 2026-12-16 with Minecraft Java Edition 1.21.1 and NeoForge 21.1.268.
[Local inspection](../../INDEX.md) and [versioned documentation](https://docs.neoforged.net/docs/1.21.1/items/interactionpipeline/).

The held item and the targeted block expose different methods. Existing subclasses can override inherited behavior.
Local `members` results for `net.minecraft.world.item.Item` distinguish three contexts.

| Method | Input that identifies the action | Return type |
|---|---|---|
| `use` | Level, player and hand | `InteractionResultHolder<ItemStack>` |
| `useOn` | `UseOnContext` | `InteractionResult` |
| `interactLivingEntity` | Stack, player, living target and hand | `InteractionResult` |

In `net.minecraft.world.level.block.state.BlockBehaviour`, both protected methods receive state, level, position, player and hit result.
`useItemOn` also takes a stack and hand. It returns `ItemInteractionResult`.
`useWithoutItem` returns `InteractionResult`. Its name alone cannot establish the player's hand contents.

Signatures leave dispatch order and fallback unresolved. Relevant evidence includes the concrete override, [events](../neoforge/events.md) and actual outcomes for both hands.
