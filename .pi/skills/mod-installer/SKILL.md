---
name: mod-installer
description: "Use when the player requests installation, an update, a play check or uninstallation of a bound workspace mod."
---

# Install a mod into the game

## Check the target

1. Identify the bound mod directory and requested action. If the binding is missing, stop and report it.
2. Run `check_game_paths`. Check the launcher profile, instance directory and version before any installation or deletion.
3. If the binding changed, follow `setup-workspace` and confirm the intended instance before continuing.
4. Ask the player to close the game before changing its files.

## Install or update

1. Run `check_runtime` with `mode=play`. Follow `setup-workspace` for missing requirements.
2. Run `validate_mod` with `modDir=your_mods/<mod_directory_name>`.
3. For each requested side, require passing evidence for every required scenario, including the isolated client test for single-player.
   Match each report to the tested side, current main JAR digest and dependency digests.
   For installation alone, stop if evidence is missing. Report the missing check without writing test files.
   For authorized development, follow `mod-creator` for missing checks.
4. On a failed or uncovered test, stop before installation.
5. Run `install_mod` with `action=install` for the bound project. Use the same action for updates.
6. Check the result before reporting installation. Keep the probes and test worlds outside the player instance.

## Uninstall

1. On request, run `install_mod` with `action=uninstall`. Keep the project, other mods and saves.
2. For either action, stop on changed files, duplicate IDs or unclear ownership. Never replace or delete conflicting files manually.
3. Report the blocked action and the copy that needs review.

## Restart and check play

1. Ask the player to restart through the selected launcher profile.
2. Check the current launch log for this mod and version. A loader count alone cannot establish loading.
3. For Hello Pi, check the title button twice. Look for `[Hello Pi] Client initialized` in this launch.
4. For Waystation Lamp, use a fresh world. Craft and place the lamp, then toggle it twice empty-handed.
5. For Station Coordinates, use the confirmed trigger on a gold block. Check one correct message and unchanged item count.
6. After uninstallation, check that the feature is absent in a fresh session. Avoid opening worlds that require missing content.
   Report missing launch or gameplay evidence explicitly. Report dedicated servers and multiplayer separately as unverified.
7. If the player requests installation or uninstallation only or forbids other file changes, report in text only.
   Let `install_mod` manage the main JAR and its receipt. Leave all other files unchanged, including the result page.
8. Otherwise, update the result page through `mod-page` only if the request permits page edits and the page is writable.
   If either condition fails, report in text only.
