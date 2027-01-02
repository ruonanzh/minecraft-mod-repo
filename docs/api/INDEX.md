# NeoForge API Wiki

## Find an API by task

- [Events](topics/events.md) — Damage before and after armor, absorption, healing, drops, targets, spawning, interaction, player actions, blocks, ticks and server lifecycle.
- [Content, storage and data](topics/content.md) — Registration, capabilities, item handlers, attachments, persistence, fluids, recipes, loot, world generation and data generation.
- [Client, network and server](topics/client.md) — Rendering, screens, key mappings, sounds, model loading, packets, synchronization, permissions and server commands.
- [All packages and types](neoforge/INDEX.md) — Task keywords by package. Each package lists type names, nested classes and available Javadoc excerpts.

For matching NeoForge types, `inspect_game_api` and `inspect_game_code` return local Javadoc and comparison links.
In Code Mode, [read the paths in `result.wiki`](../method-bytecode.md#compare-neoforge-apis).

Topic notes and package keywords summarize common choices. The linked type pages preserve the original local Javadoc, including tags and cross-references.
An empty entry means the declaration has no local comment. A superclass or interface can supply inherited documentation.
Member labels omit modifiers and some type information. Line numbers refer to the start of the declaration in the source archive.
The catalog covers explicit public and protected declarations. It excludes inherited and compiler-generated members.

## Scope and sources

The [package catalog](neoforge/INDEX.md) gives the exact Minecraft Java Edition and NeoForge versions, the source archive and its SHA-256.
This collection covers `net.neoforged.neoforge`. For Minecraft methods and exact signatures, see [local code queries](../method-bytecode.md).
The [developer guides](../INDEX.md) describe larger systems and include examples.

NeoForged and contributors hold the copyright to the NeoForge comments. See the [LGPL 2.1 license](LGPL-2.1.txt).
[LenientUnboundedMapCodec](neoforge/common/LenientUnboundedMapCodec.md) carries the Microsoft Corporation [MIT license](MIT.txt).
The generator extracts declarations and comments and formats them as Markdown. It omits implementations and trims whitespace.
See [maintenance instructions](../../scripts/api-wiki/README.md) for updates.
