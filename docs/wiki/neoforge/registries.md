# Registry identity and display names

Checked 2026-12-16 with Minecraft Java Edition 1.21.1 and NeoForge 21.1.268.
[Local inspection](../../INDEX.md) and [versioned documentation](https://docs.neoforged.net/docs/1.21.1/concepts/registries/).

An entry has a namespace and path within a registry. A block and its inventory item can share that text across different registries.
The manifest's `modId` identifies the mod. Its `displayName` labels the mod. Neither establishes which entries the project registers.

Local `read` of `net/neoforged/neoforge/registries/DeferredRegister.java` distinguishes these helpers.

| `members` query | Returned handles |
|---|---|
| `net.neoforged.neoforge.registries.DeferredRegister$Blocks` | `registerBlock` returns `DeferredBlock<B>`. |
| `net.neoforged.neoforge.registries.DeferredRegister$Items` | `registerItem` returns `DeferredItem<I>`. `registerSimpleBlockItem` returns `DeferredItem<BlockItem>`. |

A declaration alone leaves bus attachment unconfirmed. Look for `register` on the project's mod event bus.
Block states, item form, translations and drops have separate references. A display change can preserve registry identity.
