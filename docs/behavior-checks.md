# Behavior checks

Choose observations from the requested effects and the behavior to preserve. Include boundaries and cases where nothing should change.
Review trusted UTF-8 Java sources under `your_mods/<mod_directory_name>/.preview/`. Keep them outside the mod source tree.
The runner loads the current main JAR and a separate test helper in an isolated game directory. See [project commands](project-commands.md) for flags and prerequisites.

## Isolated client

Use `Behavior.java` for game logic, recipes, controls, screens and rendering. By default, the client opens a fresh flat survival world on peaceful difficulty.
For natural structures, use `--world normal --seed 123`. Compare the same location with `--no-structures` and the same seed.
The switch changes the world's structure generation setting. Check the target structure itself to determine whether it generated.
Each run gets a new test class and save. Static fields in the main mod can persist while the client stays open.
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
- `craft(player, grid)` returns the `ItemStack` taken from a crafting menu, or an empty stack. Supply nine item ID strings in row order, using empty strings for empty slots. Each occupied slot starts with one item supplied by the test. `craftDetailed(player, grid)` returns a `Craft` with `output()` and `remaining()` for all nine slots after taking the result. The caller handles output transfer.
- `craftInInventoryGrid(player, grid)` returns a `Craft` for the four slots of the inventory grid. Use four IDs in row order. Inspect `remaining()` and the inventory for returned containers. Reset inventory and world state between observations.

## Evidence

Under `.preview/test-runs/<runId>/`, `plan.json` binds the requested IDs, sources, tools and the build before launch.
The top-level `verdict.json` records the result. The `client/` directory keeps the source snapshot, helper JAR, process record and logs.
In `client/process.json`, `clientRun` identifies the run that started the game. `clientReused` indicates whether the game was already running.

- In `client/`, inspect `report.json` for checks, ticks, sessions and frames. Compare screenshots in `evidence/` with the requested appearance.
- `worldPreset`, `seed` and `generateStructures` record the world settings from the integrated server. The seed is a decimal string.
- For input, inspect `inputs` entries for `commandId`, `holdMs`, `pressed`, `released` and `using`. Compare these with the observed effects.

Client tests are optional. A recorded failure blocks installation until the same JAR passes or a corrected build replaces it.
Keep all previously required IDs for the same main JAR, including failed observations. Recheck the promised behavior after rebuilding.
Older records remain available for comparison. Installation alone confirms no gameplay behavior.
Report actual player loading, play and multiplayer results separately.
