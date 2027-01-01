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

| Design | Where to define the offers |
| --- | --- |
| A particular vanilla villager at a generated site has fixed stock. | Set `Offers.Recipes` in the [template](#waystation-merchant). |
| A custom merchant type shares its trades across sites or has its own restock rules. | Define the defaults in Java, as in the [resident merchant](#resident-merchant). |

When Java owns the default trades, a template can place the custom entity by ID, position and rotation.
Include template offers only when the site needs its own list. Saved offers can take precedence over new defaults.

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

To inspect one `MerchantOffer` constructor, [select an overload by parameter type](../method-bytecode.md#select-an-overload).

For an [authorized check](../behavior-checks.md), compare the price on screen with the inventory change after taking the result.
Try an insufficient payment and close the menu with a payment still inside. Check the returned items and remaining uses.
Reopen the same merchant after saving. A fresh merchant cannot establish whether stock persisted.
See [NPC interactions and rewards](npc.md) for a limit that applies separately to each player.

## Resident merchant

The [miller](../../reference/resident_merchant/src/main/java/dev/gameragent/Miller.java) extends `WanderingTrader`.
Each miller sells two loaves of bread for five wheat, up to three times per game day.
The [registration](../../reference/resident_merchant/src/main/java/dev/gameragent/Main.java) adds a separate entity type.
The [client renderer](../../reference/resident_merchant/src/main/java/dev/gameragent/MillerRenderer.java) reuses the vanilla appearance.

### Where the server stores offers

Compare these two [method implementations](../method-bytecode.md) in the local build.

`inspect_game_code`

```json
{"action":"bytecode","query":"WanderingTrader","method":"getOffers"}
```

`inspect_game_code`

```json
{"action":"bytecode","query":"WanderingTrader","method":"overrideOffers"}
```

In 1.21.1, `AbstractVillager.getOffers()` initializes the list before it calls `updateTrades()`.
The miller adds its offer to that list inside `updateTrades()`.
The inherited `AbstractVillager.overrideOffers()` returns immediately. Passing a new list to it leaves the server's offers unchanged.

The base class saves the offers and their usage counts. The miller also saves the last stock day.
On the first interaction of a later day, the server resets uses before it opens the menu.
An open menu does not refresh at sunrise. A per-player reward needs [separate progress](npc.md#where-progress-belongs).

### Run the example

Initialize a new project from the workspace root.

```sh
node tools/mod-dev/run.ts init resident_merchant blank
```

Copy the contents of [src/main](../../reference/resident_merchant/src/main) into `your_mods/resident_merchant/src/main/`, replacing the generated example files.
Keep the generated build files.

```sh
node tools/mod-dev/run.ts build resident_merchant --offline
```

With the mod loaded, the summon command is `/summon resident_merchant:miller ~ ~ ~`.
For an [authorized check](../behavior-checks.md), create the project's `.preview/` directory if needed.
Copy [Behavior.java](../../reference/resident_merchant/Behavior.java) there.

```sh
node tools/mod-dev/run.ts test resident_merchant --offline --check muted --check spawn --check offer --check sale --check reload --check sold-out --check restock --check same-day
```

## Waystation merchant

The [merchant recipe](../../reference/waystation_merchant/build.mjs) reuses the [waystation](../structure/vanilla.md#natural-generation) and its generation data.
It adds a closed spruce door and a counter. See the [route from the porch](../structure/reachability.md#waystation-merchant) to the customer position.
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
