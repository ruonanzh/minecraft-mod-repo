---
name: setup-workspace
description: "Use for initial setup, after a launcher profile or machine changes, or when the player asks whether the workspace is ready."
---

# Get the workspace ready

Check Minecraft Java Edition 1.21.1 and NeoForge 21.1.268. Setup requires no bound mod directory.

## 1. Required input

Use play mode by default. Choose development mode before building a mod.
For status requests and read-only helper sessions, run only `check_game_paths` and `check_runtime`. Report missing prerequisites and stop.

## 2. Steps

Run each step separately. Wait for its result before starting the next step.

1. If the player supplied a launcher root, pass it as `path` to `set_game_dir`. Otherwise run `try_set_game_dir` without arguments.
2. If discovery fails, ask the player for the launcher root. Pass it as `path` to `set_game_dir`.
3. If the player selects an existing launcher profile, pass its `profileFile` and `profileKey` with `path`. Never choose by display name.
4. Run `check_game_paths` without arguments. Stop on failure. A planned instance has no game directory yet.
5. Run `check_runtime` with `mode="play"` or `mode="development"`. On failure, follow `NEXT:`.
6. If setup requires installation, explain the downloads and profile changes. Check that the game and Minecraft Launcher are closed.
7. For requested setup, run `install_runtime` automatically in the same mode to create the instance or download missing dependencies. Repeat `check_game_paths` and `check_runtime` for that mode.

## 3. Acceptance

- For play, require an actual instance and PASS from both checks.
- For development, require PASS from the path check and the development check.
- Report launch evidence separately. A successful installation alone does not prove that the game loaded a mod.

## 4. Common errors

- If a profile key is occupied, ask the player to select that existing instance or another launcher root.
- If profiles share an instance directory, stop. Ask for an independent instance.
- If the profile file is damaged, preserve it. Ask the player to restore it in Minecraft Launcher.
