# Right-click events and sides

Checked 2026-12-16 with Minecraft Java Edition 1.21.1 and NeoForge 21.1.268.
[Local inspection](../../INDEX.md) and [versioned documentation](https://docs.neoforged.net/docs/1.21.1/concepts/events/).

Gameplay listeners belong on the game event bus. Registration hooks use the mod event bus.
Local `read` of `net/neoforged/neoforge/event/entity/player/PlayerInteractEvent.java` exposes distinct targets.

| Nested class | Distinction |
|---|---|
| `EntityInteractSpecific` | Includes a local hit position. |
| `EntityInteract` | General entity interaction. |
| `RightClickBlock` | `setUseBlock` and `setUseItem` accept separate `TriState` values. |
| `RightClickItem` | Item use has its own cancellation result. |

For nested signatures, `members` accepts `net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickBlock`.
Cancellation and selective use controls have different scopes. Check the event's cancellation implementation and subsequent [item or block calls](../minecraft/items-blocks.md).

A single-player client also hosts a logical server. [Logical sides](https://docs.neoforged.net/docs/1.21.1/concepts/sides/) determine which code owns a world change.
A client animation cannot prove server state. Relevant observations include the acting hand, duplicate effects and any default behavior that still runs.
