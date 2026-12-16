---
name: mod-creator
description: "Use for Minecraft Java Edition mod research, proposals, creation, and changes to an existing project."
---

# Make a mod

## Start with the request

1. Read [the documentation index](../../../docs/INDEX.md) and open the closest example.
2. Prefer matching game code, original resources and current behavior over guides.
3. For research alone, look up the question below, answer in the player's language and stop.
4. For a reported failure, separate the player's run from documented behavior. Identify the missing evidence.
5. For creation or revision, identify the player action, expected effect and choices. Check facts that affect the design.
6. If no directory is bound, call `create_mod_folder` before the first write. Reuse the binding for every revision.
7. Follow `mod-page`. Write only the proposal under `.preview/`, link it and end the turn.
8. Wait for explicit confirmation of the current proposal. Comments and selections alone authorize only proposal revisions.

## Look up an open question

Game Helper cannot use `inspect_game_code`. Use available read-only references, report missing evidence and stop in that session.
Only follow these inspection steps in a mod development session.

1. Use `inspect_game_code` on the selected build. For localized names, use `translate` with the matching locale.
2. Use `search` for entry paths and `read` for exact entries. Read mod names from the bound resources.
3. If source is unavailable, use `members` for signatures. Leave method behavior unconfirmed.
4. Record the build and entry path. If the installation is missing, report the gap and offer `setup-workspace`.

## Choose the workflow

For Station Coordinates, use `interaction` with the blank template and ID `station_coordinates`.
For Waystation Lamp, use `item-block` with `pi-lamp`.
Use `recipe-loot` for its metal and `texture-model` for its lit pane.
For revisions, resolve conflicting comments and selections with the player before seeking confirmation on the same page.

## Implement the confirmed proposal

1. Follow `setup-workspace` for `check_runtime` with `mode=development`. Resolve missing tools before building.
2. Use the session's authorized shell (`bash` or `powershell`) from the workspace root. If neither shell is available, report the blocker and stop.
   Both use the same commands. Check `node --version` for Node.js 22.19 or later.
3. Replace `NAME` with the bound mod directory name alone. Check the binding before each command.
4. For an existing project, skip initialization and preserve unrelated edits.
5. For a new project, run exactly one matching command.

```sh
node tools/mod-dev/run.ts init NAME hello-pi
node tools/mod-dev/run.ts init NAME pi-lamp
node tools/mod-dev/run.ts init NAME blank station_coordinates
node tools/mod-dev/run.ts init NAME blank
```

6. Implement the agreed changes in the bound project. Preserve registry IDs when revising existing content.

## Build and test

1. With cached dependencies, prefer `--offline` for builds and tests. Omit it when dependencies need downloading.
2. Run `node tools/mod-dev/run.ts build NAME --offline`. On failure, locate the first compiler error and correct its cause.
3. Run `validate_mod` with `modDir=your_mods/<mod_directory_name>`. Resolve failures and rebuild after source changes.
4. After validation passes, run only the matching isolated client test against that main JAR.

For Hello Pi, check the exact button label, advancing clock and repeated toggles across a menu visit.

```sh
node tools/mod-dev/run.ts test NAME --scenario title-clock --label "Hello Pi" --offline
```

For Waystation Lamp, check recipe loading, placement, empty-hand toggles and measured light.

```sh
node tools/mod-dev/run.ts test NAME --scenario waystation-lamp --block pi_lamp:waystation_lamp --recipe pi_lamp:waystation_lamp --light 15 --metal minecraft:copper_ingot --offline
```

If the player confirms dimming to 10, change only the lit value in `PiLamp.java` from 15 to 10.
Keep the off value at zero. Repeat the build and validation, then update the expected light.

```sh
node tools/mod-dev/run.ts test NAME --scenario waystation-lamp --block pi_lamp:waystation_lamp --recipe pi_lamp:waystation_lamp --light 10 --metal minecraft:copper_ingot --offline
```

For the iron revision at light level 15, include the pane change only if confirmed.

```sh
node tools/mod-dev/run.ts test NAME --scenario waystation-lamp --block pi_lamp:waystation_lamp --recipe pi_lamp:waystation_lamp --light 15 --metal minecraft:iron_ingot --offline
```

For Station Coordinates, select the command matching the confirmed trigger.

```sh
node tools/mod-dev/run.ts test NAME --scenario station-coordinates --trigger minecraft:paper --offline
node tools/mod-dev/run.ts test NAME --scenario station-coordinates --trigger minecraft:feather --offline
```

## Acceptance and recovery

Repeat all required scenarios for each new main JAR. Match the dependency digests and tested side.
Report results separately for each tested environment. Dedicated servers and multiplayer remain unverified.
Reuse static checks only when their inputs, tools and dependencies match.

1. Check the current run under `.preview/client-check/`. Match the verdict and main JAR digest to this build.
2. If the test fails, read its `verdict.json` and `gradle.log`. Separate setup failures from gameplay failures.
3. Fix the cause and repeat affected checks. Never lower expectations to pass a test.
4. If no scenario covers the change, report it as unverified and stop before installation.
5. Use `mod-page` for a result page with observed behavior and outstanding checks. Link it and invite further changes.
6. For requested installation after a passing test, follow `mod-installer`.
