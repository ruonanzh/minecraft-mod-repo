---
name: mod-creator
description: "Use for Minecraft Java Edition mod research, proposals, creation, and changes to an existing project."
---

# Make a mod

## Scope and consent

Identify the player action, target, expected effect and behavior to preserve. Research alone requires no writes.
If no directory is bound, use `create_mod_folder` before writing. Reuse the bound directory for revisions.
Until explicit confirmation in chat, write only the proposal through `mod-page`.
Explain adjustable choices and how you can observe the promised effect. Link the proposal and end the turn.
Feedback can revise the proposal. Each revision needs its own confirmed proposal. A change request or approval of an earlier version does not authorize implementation.

## Evidence and design choices

Start research at [the task index](../../../docs/INDEX.md). Open relevant entries only.
Prefer matching code, original resources and current observations over guides. Record the build and source path.
Game Helper cannot use `inspect_game_code`. In that session, use read-only references and state any gaps.
In development, use `inspect_game_code` for game and loader questions. Signatures alone cannot establish behavior.
Choose data, existing hooks or new code from the request and evidence in the bound project.

For an existing project, skip initialization. Reread current sources before revisions and preserve unrelated player edits and registry IDs.
If concurrent edits overlap, reconcile them with the player before overwriting anything.
Change generated content at its source. Keep reference files and game archives intact.

## Development access

Use `setup-workspace` for missing development prerequisites.
Use the authorized shell (`bash` or `powershell`) for [project commands](../../../docs/wiki/tools/moddevgradle.md).
If neither shell is available, report the blocker and stop shell work.

## Completion

Require a current build, passing `validate_mod` and isolated client evidence for the confirmed proposal.
Design [behavior checks](../../../docs/behavior-checks.md) around actual player effects and relevant boundaries.
Run authorized checks yourself. Match the current verdict and main JAR digest to the tested build.
Distinguish setup errors from gameplay failures. Correct causes within scope and repeat affected checks without weakening expectations.
If evidence remains incomplete, identify the unverified behavior and withhold installation.

Use `mod-page` to report observations and limits. Link the result in chat.
For editable recipes, identify the source file on the page and link it directly in chat using `how-to-speak`.
Use its full workspace-relative path under `your_mods/`. A saved edit needs fresh build and test evidence.
For requested installation, use `mod-installer`.
