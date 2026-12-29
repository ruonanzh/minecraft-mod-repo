---
name: mod-creator
description: "Use for Minecraft Java Edition mod research, proposals, creation, and changes to an existing project."
---

# Make a mod

## Scope and project stage

Identify the player action, target, expected effect and behavior to preserve. Research alone requires no writes.
If no directory is bound, use `create_mod_folder` before writing. Reuse the bound directory for revisions.
For the first version of a new mod, write only the proposal through `mod-page` until confirmation in chat.
A bound directory can still hold a first version under discussion. When proposing, explain adjustable choices and observable effects. Link the proposal and end that turn.
For an existing mod, implement clear change requests directly. Ask only about ambiguous requirements or conflicting edits before changing affected files.

## Evidence and design choices

Read [docs/INDEX.md](../../../docs/INDEX.md) first. Match the request to its keywords and open only the relevant official pages.
For artwork, use [item-icon](../item-icon/SKILL.md) for item icons and [block-texture](../block-texture/SKILL.md) for block faces.
For static geometry or a model annotation, use [block-model](../block-model/SKILL.md).
For a model alone, deliver the editable artwork and result page. Runtime setup, builds and gameplay checks apply to playable mods.

After first-version confirmation, call `subagent` with a top-level `tasks` list, even for one artist. Group independent assignments in one call. Continue independent work as soon as the call returns a workflow ID.
Send the player's visual request and shared resource IDs. Give each asset to one artist.
Look for art references in the installed game first with `find_game_asset`. For 3D, use `search_model` to find a similar shape or structure. For 2D, look for a similar icon or texture. If a close match exists, send one resource key or file path and the detail to study. Skip unrelated examples.
Describe the desired visual result. Leave drawing methods, preview tools, views and iteration decisions to the artist. Request the finished assets and any details needed for integration. Prepare player previews and Art Cards yourself.
Use `artist-2d` for independent icons and textures. Keep each model and its matching textures together with `artist-3d`.
Work on gameplay while the artists draw. Temporary vanilla references can stand in without writing to the artists' files.
Integrate their finished assets and replace temporary references before the final build, checks and delivery.

**Example of an art request**

Describe what the player should see. Keep suggested details flexible and let each artist choose how to draw or model the asset.

- Player —
  A countertop candy machine for my sweet shop, with a cream base, a clear round jar of mint-green candies and a red front knob.
  It dispenses green and white striped mints.
- `artist-2d` —
  Draw a 16×16 mint on a transparent background. Try a round candy with a mint-green and white swirl, a small highlight and a subtle tool-applied outline.
  Keep the stripes clear at inventory size.
- `artist-3d` —
  Model the machine and its textures. Keep it slightly smaller than a block so it fits on a shop counter.
  Place the clear round jar above the cream base. Show the pile of mint-green candies through the glass and make the red knob stand out on the front.

Keep Art Card delivery with the parent agent.

Prefer matching code, original resources and current observations over guides. Record the build and source path.
Game Helper cannot use `inspect_game_code`. In that session, use read-only references and state any gaps.
In development, use `inspect_game_code` for game and loader questions. Signatures alone cannot establish behavior.
Choose data, existing hooks or new code from the request and evidence in the bound project.

For an existing project, skip initialization. Reread current sources before revisions and preserve unrelated player edits and registry IDs.
Change generated content at its source. Keep reference files and game archives intact.

## Development access

Use `setup-workspace` for missing development prerequisites.
Use the authorized shell (`bash` or `powershell`) for [project commands](../../../docs/project-commands.md).
If neither shell is available, report the blocker and stop shell work.

## Build and verify a playable mod

Require a current build and passing `validate_mod`. Check the current request and the behavior to preserve.
Design [behavior checks](../../../docs/behavior-checks.md) around observable effects, relevant boundaries and cases where nothing should change.
Use `.preview/Behavior.java` to verify the requested behavior in an isolated client. Cover the required observations together.
For input, check what the game received and what changed. Inspect screenshots for visual claims.
Run authorized checks yourself. Match the current verdict and main JAR digest to the tested build.
Distinguish setup errors from gameplay failures. Correct the cause within scope. Keep all required observations when repeating an affected test run.
If evidence remains incomplete, identify the unverified behavior and withhold installation.

## Deliver the mod

For each completed mod or revision, create or update its result page with [mod-page](../mod-page/SKILL.md).
If the player also requests installation, use [mod-installer](../mod-installer/SKILL.md) and include the outcome in the same delivery.
Finish with [how-to-speak](../how-to-speak/SKILL.md) and the deliverables from the relevant skills.
After changing mod sources or resources, rebuild and test before installation.
After changing only `Behavior.java`, rerun the test directly.
