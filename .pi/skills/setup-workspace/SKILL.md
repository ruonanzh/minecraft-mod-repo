---
name: setup-workspace
description: "Prepare Minecraft play and development runtimes on first setup, after a machine or launcher profile change, or when prerequisites are missing. Check readiness on request."
---

# Get the workspace ready

Prepare Minecraft Java Edition 1.21.1 and NeoForge 21.1.268 for play, GameTest and hidden client testing.
Setup requires no bound mod directory.
Read [runtime dependencies](../../../docs/runtime-dependencies.md) for required files, download sources, ownership and recovery.

## Decide whether to make changes

For status requests and read-only helper sessions, run only `check_game_paths` and `check_runtime`.
If the path check passes, check the requested runtimes. Report readiness and missing prerequisites, then stop.

## Resolve the launcher root and instance

- If the player supplied a launcher root or profile file path, pass it as `path` to `set_game_dir`.
- Otherwise run `try_set_game_dir` without arguments.
- If the player selects an existing launcher profile, supply its `profileFile` and `profileKey`. Identify it by key.
- If discovery or selection fails, review the reported paths, profiles and failure reason. Check what you can safely verify. Follow `NEXT:` for unresolved issues.
- Run `check_game_paths` without arguments. Follow `NEXT:` on failure. A valid `planned` instance can pass before its instance directory exists.

## Check and prepare each runtime

For complete setup or a general readiness check, use all three rows.
For a targeted request, use each row that matches the requested environment.
After the path check passes, run `check_runtime` for each selected row. Wait for each result.

| Runtime | Arguments |
|---|---|
| Play in the player instance | `mode="play"` |
| Development for builds or headless GameTest | `mode="development"`, `target="gametest"` |
| Development with a hidden client | `mode="development"`, `target="client"` |

- If a check fails, follow `NEXT:`.
- Before installation, explain what may need downloading. Report a file as downloaded or reused only when the evidence shows its source. Minecraft Launcher supplies the client JAR and game assets.
- If play setup needs installation, explain the profile changes. Check that Minecraft and Minecraft Launcher are closed.
- During requested setup, run `install_runtime` automatically for missing dependencies with the same mode and target.
- When both need installation, prepare play before GameTest so development can reuse the files. Keep development-only requests independent of play.
- If an installation fails, address the reported `NEXT:` before retrying. When Minecraft Launcher needs to repair game files, wait for the player.
- After installation, repeat `check_game_paths` and every selected `check_runtime` call. For complete setup, repeat all three runtime checks.

## Acceptance

- Require `PASS` from `check_game_paths` and every selected `check_runtime` call. For complete setup, require play and both development targets to pass.
- Require an `actual` instance for play. Development-only setup accepts a valid `planned` instance.
- GameTest `PASS` confirms preparation. The client target prepares the ModLens and Zod archives without a graphical launch.
- Report any actual launch and mod load evidence separately from setup.

For path, download and preparation failures, see [troubleshooting](../../../docs/runtime-dependencies.md#troubleshooting).
