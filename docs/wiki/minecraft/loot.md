# Drops and rewards

Checked 2026-12-16 with Minecraft Java Edition 1.21.1 and NeoForge 21.1.268.
[Local inspection](../../INDEX.md) and [versioned documentation](https://docs.neoforged.net/docs/1.21.1/resources/server/loottables/).

Local `read` of `data/minecraft/loot_table/blocks/dirt.json` shows `type` set to `minecraft:block`.
Its single pool has `rolls` set to one and `bonus_rolls` set to zero.
The pool requires `minecraft:survives_explosion`. Its item entry names `minecraft:dirt`.
A roll counts selection attempts. Conditions can prevent output. A single observed drop cannot establish a probability.

A replacement table can change unrelated pools. An addition to generated loot may fit a NeoForge modifier.
In `net/neoforged/neoforge/common/loot/IGlobalLootModifier.java`, `apply` receives generated stacks and a `LootContext`.
The returned list determines what the modifier passes onward. Its implementation and activation conditions determine which rewards survive.
Crafting recipes have separate inputs and results.
