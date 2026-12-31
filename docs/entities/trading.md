# Trading in Minecraft Java Edition 1.21.1

## Candidate or guaranteed offer?

| Request | Relevant scope |
| --- | --- |
| A villager profession can sell an item | `VillagerTradesEvent` supplies candidates by profession and level. |
| A wandering trader can sell an item | `WandererTradesEvent` exposes generic and rare lists. |
| One merchant always stocks an item | The individual merchant holds the actual offers. |

### Trade selection

NeoForge builds the candidate lists during reload. Villagers select from their level's candidates.
A wandering trader selects several generic offers and one rare offer under the standard rules.
Adding a candidate preserves the other choices in that list. One merchant may still lack that offer.
An existing merchant can already have saved offers. Compare several fresh merchants and check the original offers separately.

**Look up the two events**

`inspect_game_code`

```json
{"action":"search","query":"VillagerTradesEvent.java"}
```

`inspect_game_code`

```json
{"action":"read","query":"net/neoforged/neoforge/event/village/WandererTradesEvent.java","limit":60}
```

### One merchant

`AbstractVillager` holds the offers for an individual. A [structure template](../structure/recipe-api.md#template-entities) can supply them in the villager's NBT.
Recreating offers on each interaction can reset stock. A profession change can also affect the list.
Consider whether the resident can move, work or restock. Compare a nearby ordinary villager of the same profession.

`inspect_game_api`

```json
{"action":"members","query":"AbstractVillager","member":"offer"}
```

## Prices and stock

`MerchantOffer` stores the inputs, result and usage count. Compare `getBaseCostA()` with `getCostA()` for the price the player pays.
An offer can require a second input. Check `getCostB()` and the actual changes to both stacks.
`getUses()` counts completed exchanges. `getMaxUses()` limits the offer until a restock.
Restocking depends on the merchant and its conditions. A usage limit alone gives no restock schedule.

`inspect_game_api`

```json
{"action":"members","query":"MerchantOffer","member":"cost"}
```

For an [authorized check](../behavior-checks.md), compare the price on screen with the inventory change after taking the result.
Try an insufficient payment and close the menu with a payment still inside. Check the returned items and remaining uses.
Reopen the same merchant after saving. A fresh merchant cannot establish whether stock persisted.
See [NPC interactions and rewards](npc.md) for a limit that applies separately to each player.

## Waystation merchant

The [merchant recipe](../../reference/waystation_merchant/build.mjs) reuses the [waystation](../structure/vanilla.md#natural-generation) and its generation data.
Rowan sells one compass for two emeralds. This stationary merchant can sell two compasses and does not restock.
Other villagers keep their normal offers.

For a new project named `waystation`, run these commands from the workspace root.

```sh
node tools/mod-dev/run.ts init waystation blank
node tools/structure/run-build.mjs reference/waystation_merchant/build.mjs --out-dir your_mods/waystation/.preview/waystation
```

Copy the [data directory](../../reference/structure/waystation/data) into `your_mods/waystation/src/main/resources/`.
Copy the exported `waystation.nbt` into `src/main/resources/data/waystation/structure/` inside the project.
The original recipe produces the same filename without the merchant. Use the merchant recipe's output for this example.

```sh
node tools/mod-dev/run.ts build waystation --offline
```

For an authorized test, copy [Behavior.java](../../reference/waystation_merchant/Behavior.java) to the project's `.preview/Behavior.java`.
See the [client test options](../project-commands.md).

```sh
node tools/mod-dev/run.ts test waystation --offline --world normal --seed 123 --check muted --check generation --check merchant --check ordinary --check insufficient --check cancel --check trade --check reload --check sold-out
```
