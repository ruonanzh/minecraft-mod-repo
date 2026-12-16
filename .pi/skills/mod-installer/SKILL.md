---
name: mod-installer
description: "Use when the player requests installation, an update, a play check or uninstallation of a bound workspace mod."
---

# Manage the requested game copy

## Target and ownership

Require a bound mod directory. Check the launcher profile, instance directory and version through `check_game_paths`.
If the binding changed, use `setup-workspace` and confirm the intended instance before modifying files.
Require a closed game for file changes. Keep probes and test worlds outside the player instance.
Stop on changed copies, duplicate IDs or unclear ownership. Report the conflict without manually replacing or deleting files.

## Eligible actions

For installation or updates, use `setup-workspace` for missing prerequisites. Require play readiness from `check_runtime` and passing `validate_mod`.
Compare the current request and behavior to preserve with the latest passing observations from GameTest or the hidden client.
If both environments have required checks, require both in the same run. A simulated player cannot establish client input.
Require the same main JAR digest and current sources. A passing unrelated check cannot establish coverage.
For missing evidence, run only authorized checks through `mod-creator`. If file changes are restricted, use read-only checks. Withhold installation until evidence covers all required behavior.
Use `install_mod` for the requested action. Uninstallation preserves the project, other mods and saves.

## Evidence for the player

Check the tool result. Report installation, loading, play and multiplayer observations separately.
For a play check, use a fresh launch of the selected profile and inspect this mod's identity and version in current logs.
Check the requested effects and preserved behavior within authorization. After uninstallation, check absence without opening saves that depend on missing content.
If blocked, report the missing observation. Ask only for actions that require the player.

If the player requests installation or uninstallation only or forbids other file changes, report in text only.
Let `install_mod` manage the main JAR and its receipt. Leave all other files unchanged, including the result page.
Otherwise, update the result page through `mod-page` only if the request permits page edits and the page is writable.
