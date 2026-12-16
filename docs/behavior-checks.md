# Behavior checks

Choose observations from the requested effects and the behavior to preserve. Include boundaries and cases where nothing should change.
Review trusted UTF-8 Java sources under `your_mods/<mod_directory_name>/.preview/`. Keep them outside the mod source tree.
Both runners load the current main JAR. See [project commands](project-commands.md) for flags and prerequisites.

## GameTest server

Use the default server for recipes, remainders, drops, events, block state, durability and timing.
The [runner](../tools/game-test/run.ts) registers cases in a separate test mod. It uses an empty structure and a 600-tick timeout per case.
A simulated player cannot establish client input, rendering, dedicated server compatibility or multiplayer behavior.

In `ServerChecks.java`, declare `package dev.gameragent.checks;` and `public class ServerChecks`.
Each `public static void case_name(Probe p)` method declares a required case. Use distinct names matching `[a-z][a-z0-9_]*`.
The [Probe](../tools/game-test/project/src/main/java/dev/gameragent/checks/Probe.java) exposes `p.h` (`GameTestHelper`), `p.level` (`ServerLevel`) and `p.player` (a survival `FakePlayer`).
Reset relevant world state, inventory, drops and timers between observations.

- Call `p.check("id", actual, expected)` directly in the case body. Use at least one unique literal ID matching `[A-Za-z0-9_.-]+` per case.
- Execute every declared assertion exactly once. The probe compares objects with `Objects.equals`. Match Java types, including numeric wrappers.
- Synchronous cases finish on return. For scheduled observations, call `p.defer()` before returning and `p.done()` once in the final callback.
- Schedule work with `p.h`. Keep the server thread free to advance ticks. The probe handles success.

### Static crafting helpers on `Probe`

Supply item IDs in row order. Use `""` for empty slots. Each occupied slot starts with one item.

| Method | Result |
|---|---|
| `item(String id, int count)` | An `ItemStack` from the registry. |
| `id(ItemStack stack)` | The registry ID or `"empty"`. |
| `count(ItemStack stack)` | A decimal `String`. For an integer use `stack.getCount()`. |
| `slots(List<ItemStack> stacks)` | Comma-separated IDs in slot order. |
| `craftDetailed(ServerPlayer player, String... grid)` | A `Probe.Craft` from nine crafting table slots. |
| `craftInInventoryGrid(ServerPlayer player, String... grid)` | A `Probe.Craft` from four inventory crafting slots. |
| `craft(ServerPlayer player, String... grid)` | Only the nine-slot result as an `ItemStack`. |

`Probe.Craft.output()` returns the result stack. `remaining()` returns a `List<ItemStack>` after taking the result.
The helpers leave output transfer to the caller. Inspect the original slots and inventory for remainder behavior.

## Hidden client

Use `Behavior.java` for client-only mods, controls, screens and rendering. The client opens a fresh flat survival world on peaceful difficulty.
The [Scenario API](../tools/client-check/world-check/src/main/java/dev/gameragent/checks/Scenario.java) coordinates the render thread and integrated server.
The following declaration checks only a precondition.

```java
package dev.gameragent.checks;

public class Behavior extends Scenario {
    @Override public void run() throws Exception {
        server((level, player) -> {
            check("survival", player.isCreative(), false);
        });
    }
}
```

Give each observation a distinct ID matching `[A-Za-z0-9_][A-Za-z0-9_.-]*`. Supply exactly one `--check` per ID.

### Input and timing

Call `boolean holdUse(int ms)` from `run()` to hold and release the use button through local ModLens MCP.
Choose 1 to 10,000 milliseconds. Allow enough time for multiple frames. Start in the world with no open screen and the button up.
The runner requires command acknowledgment and observed press and release. It sends input only to the isolated game.
The return value reports whether a sampled frame showed `isUsingItem()` during the hold. An instant action may complete between samples.
Check the resulting game state separately. For timed effects, observe the completion event and measure subsequent game ticks.
If input fails or graphics are unavailable, report the blocked observation. Direct server calls cannot prove input.

Call these methods from `run()`. They wait for completion. Do not nest callbacks or wait on game threads inside them.

- `server((level, player) -> { ... })` receives a `ServerLevel` and `ServerPlayer`. Read or change game state here. Within this callback, `check(name, actual, expected)` records a string, boolean or number pair. Convert IDs, enum values and exact numbers outside the safe integer range to strings. Use separate checks for distinct values.
- `client(mc -> { ... })` runs on the render thread. Use this to control the view or exercise a client interaction.
- `ticks(n)` waits for at least n server ticks. Use the same server callback for observations that must share a tick.
- `screenshot("view")` saves the current frame. Choose unique names using letters, digits, underscores or hyphens. `WorldCheck.java` sets `mc.options.hideGui = true` by default. For the HUD, hotbar or held item, call `client(mc -> mc.options.hideGui = false)` and wait for rendering before capture. Inspect the image separately for visual claims.
- `rejoin()` disconnects and opens the same save again. Obtain fresh player and level references in the next callback.

### Integrated server helpers

Use these inside a server callback. The full game API remains available.

- `item(id, count)` creates a stack from a registered item ID. Set the player's main hand with `player.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, stack)`.
- `use(player)` and `useOn(player, pos, face)` invoke the server game mode with the main hand and return `InteractionResult`. The latter targets the center of a `BlockPos` face specified by `Direction`. For placement supply the supporting block and its exposed face.
- `destroy(player, pos)` invokes server block destruction with the current tool. These helpers bypass client aiming and mining time. Use client input when those are under test.
- `drops(level, pos)` counts nearby item entities by registry ID in the block volume expanded two blocks each way. Record a baseline or clear unrelated drops. Check before pickup.
- `craft(player, grid)` returns the `ItemStack` taken from a crafting menu, or an empty stack. Supply nine item ID strings in row order, using empty strings for empty slots. Each occupied slot starts with one item supplied by the test. `craftDetailed(player, grid)` returns a `Craft` with `output()` and `remaining()` for all nine slots after taking the result. The helper does not transfer the output to the player's inventory.

## Evidence

Under `.preview/test-runs/<runId>/`, `plan.json` binds requested environments, IDs, sources, tools and the build before launch.
The top-level `verdict.json` records the combined result. Each selected environment keeps its source snapshot, process record and logs.

- In `server/`, inspect `case-<name>.json` for loaded JAR identity, server class and observations. Compare the required case count with `latest.log`.
- In `client/`, inspect `report.json` for checks, ticks, sessions and frames. Compare screenshots in `evidence/` with the requested appearance.
- For input, inspect `inputs` entries for `commandId`, `holdMs`, `pressed`, `released` and `using`. Compare these with the observed effects.

Installation rechecks the latest run. Missing, failed, interrupted or stale evidence blocks installation.
Keep all previously required IDs for the same main JAR, including failed observations. Recheck the promised behavior after rebuilding.
Only projects without a new run or server test source can use compatible historical `.preview/client-check/` records.
Report actual player loading, play and multiplayer results separately.
