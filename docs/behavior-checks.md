# Behavior checks

Put a UTF-8 Java source file at `your_mods/<name>/.preview/Behavior.java`. It runs as trusted development code only in the separate test client. Review it before running. Keep it out of the mod source tree. The test client loads the built JAR and starts a fresh flat survival world with peaceful difficulty.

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

This example only checks a precondition. Derive your observations from the requested behavior, including cases where nothing should change. Give each assertion a distinct name. From the workspace root, run the following command against a built project, replacing the directory name and supplying one `--check` per assertion.

```sh
node tools/mod-dev/run.ts test <name> --scenario behavior --check survival
```

## Thread and timing

Call these methods from `run()`. They wait for completion. Do not nest callbacks or wait on game threads inside them.

- `server((level, player) -> { ... })` receives a ServerLevel and ServerPlayer. Read or change game state here. Within this callback, `check(name, actual, expected)` records a string, boolean or number pair. Convert IDs, enum values and exact numbers outside the safe integer range to strings. Use separate checks for distinct values.
- `client(mc -> { ... })` runs on the render thread. Use this to control the view or exercise a client interaction.
- `ticks(n)` waits for at least n server ticks. Use the same server callback for observations that must share a tick.
- `screenshot("view")` saves the current frame. Choose unique names using letters, digits, underscores or hyphens. Allow time for the client to render changes. Inspect the image separately for visual claims.
- `rejoin()` disconnects and opens the same save again. Obtain fresh player and level references in the next callback.

## Server helpers

Use these inside a server callback. The full game API remains available.

- `item(id, count)` creates a stack from a registered item ID. Set the player's main hand with `player.setItemInHand(net.minecraft.world.InteractionHand.MAIN_HAND, stack)`.
- `use(player)` and `useOn(player, pos, face)` invoke the server game mode with the main hand and return InteractionResult. The latter targets the center of a BlockPos face specified by Direction. For placement supply the supporting block and its exposed face.
- `destroy(player, pos)` invokes server block destruction with the current tool. These helpers bypass client aiming and mining time. Use client input when those are under test.
- `drops(level, pos)` counts nearby item entities by registry ID in the block volume expanded two blocks each way. Record a baseline or clear unrelated drops. Check before pickup.
- `craft(player, grid)` returns the ItemStack taken from a crafting menu, or an empty stack. Supply nine item ID strings in row order, using empty strings for empty slots. Each occupied slot starts with one item supplied by the test. `craftDetailed(player, grid)` returns a Craft with `output()` and `remaining()` for all nine slots after taking the result. The helper does not transfer the output to the player's inventory.

## Evidence

Each run creates a directory under `.preview/client-check/`. Inspect `report.json` for the observed values, game times, session numbers and screenshots. The external verifier checks the declared names and values, game log, save, JAR and source digests and captured files. Use `verdict.json` for the final outcome. A passing check only establishes the observations the source actually measures.
