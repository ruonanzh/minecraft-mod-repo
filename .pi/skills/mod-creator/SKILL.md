---
name: mod-creator
description: "Use for Minecraft Java Edition mod research, proposals, creation, and changes to an existing project."
---

# Make a mod

## Player communication

Use [how-to-speak](../how-to-speak/SKILL.md) throughout the conversation.
Apply it to questions, proposals, progress updates, failures and delivery.

## Workspace and project

Identify the player's goal, expected effect and behavior to preserve.
Distinguish research, new projects and changes to existing projects.

Use [setup-workspace](../setup-workspace/SKILL.md) for missing prerequisites.
Reuse the existing workspace and development environment when ready.

Research alone requires no writes.
If no directory is bound, use `create_mod_folder` before writing.
Reuse the bound directory for revisions.

## Research

Read [docs/INDEX.md](../../../docs/INDEX.md) first.

Choose the skills that match the request.

- [item-icon](../item-icon/SKILL.md) for item icons.
- [block-texture](../block-texture/SKILL.md) for block textures.
- [entity-texture](../entity-texture/SKILL.md) for mob skins and layers.
- [entity-model](../entity-model/SKILL.md) for mob shapes, bones and animations.
- [block-model](../block-model/SKILL.md) for static models.
- [minecraft-builder-skill](../minecraft-builder-skill/SKILL.md) for buildings and structures.
- [world-generation](../world-generation/SKILL.md) for structures that appear naturally in new chunks.
- [world-structure](../world-structure/SKILL.md) for existing worlds and site previews.

Prefer matching code, original resources and current observations over guides.
Record the build and source path.

Game Helper cannot use `inspect_game_api`, `inspect_game_code` or `inspect_game_data`.
In that session, use read-only references and state any gaps.

## Proposal and confirmation

For a first version, check what affects feasibility and the player's choices.
Once you can explain the design and its tradeoffs, share the proposal.

For the first version, prepare a proposal with [mod-page](../mod-page/SKILL.md). Explain the observable changes, important choices and default design. Link the proposal and wait for confirmation in chat.

Until confirmation, write only the proposal.
For proposal feedback, update the same page.

Confirmation authorizes creation of the proposed work.
Gameplay tests, installation and import require separate authorization.

For an existing mod, implement clear change requests directly.
Ask only about ambiguous requirements or conflicting edits.

## Implementation

For a first version, work out implementation details after the player confirms the proposal.
Consult the relevant documentation, game resources and worked examples.
For mob behavior and pets, see the [entity guides](../../../docs/entities/behavior.md) and the [pet example](../../../reference/INDEX.md#mod-sources).
For NPCs, see [interactions and rewards](../../../docs/entities/npc.md), [trading](../../../docs/entities/trading.md) and the [waystation merchant example](../../../docs/entities/trading.md#waystation-merchant).
For custom offers and restocking, see the [resident merchant example](../../../docs/entities/trading.md#resident-merchant).
Use `inspect_game_api` for Java signatures, `inspect_game_code` for source and method bytecode and `inspect_game_data` for game data.
For NeoForge events and API choices, compare the [API Wiki](../../../docs/api/INDEX.md) entries and their original Javadoc.
Use `find_game_asset` for visual references.
Signatures alone cannot establish behavior.
To check what a method does, use `inspect_game_code` with `bytecode`.
For bulk inspection or custom filtering, see [local Java queries](../../../docs/method-bytecode.md).

Choose the implementation method from the request and available evidence.
For existing projects, reread the current sources before editing.
Preserve unrelated player changes and registry IDs.

Change generated content at its source.
Keep reference files and game archives intact.

Use the authorized shell (`bash` or `powershell`) for [project commands](../../../docs/project-commands.md).
If neither shell is available, report the blocker and stop shell work.

### Artwork and parallel work

After first-version confirmation, call `subagent` with a top-level `tasks` list, even for one assignment. Group independent assignments in one call. Continue independent work as soon as the call returns a workflow ID.
Send the player's visual request and shared resource IDs. Give each asset to one artist.
Look for art references in the installed game first with `find_game_asset`. For static models, use `search_model` to find a similar shape or structure. For mobs, consider an existing body and its layers with `entity_model`. For 2D, look for a similar icon or texture. If a close match exists, send one resource key or file path and the detail to study. Skip unrelated examples.
Describe the desired visual result. Leave drawing methods, preview tools, views and iteration decisions to the artist. Request the finished assets and any details needed for integration. Prepare player previews and Art Cards yourself.
Use `artist-2d` for item icons and independent block textures. Keep static models and their textures with `artist-3d`.
Assign all mob artwork, including skin changes, to `entity-artist`. Keep the brief to appearance, motion, confirmed choices and shared IDs. Handle builds and player previews yourself.
Prefer existing models, bones and animations when they fit the request.
Assign block buildings to `structure-builder`. Briefly describe what the player wants to see and do. Include confirmed choices, essential site details and shared resource IDs. Let the builder choose how to build, check, preview and refine the structure.
Work on gameplay while the builder and artists work. Temporary vanilla references can stand in without writing to the artists' files.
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

**Example of a building request**

- `structure-builder` —
  Build a mossy forest cottage with a dark roof, warm windows and a potion counter.
  Leave room for visitors at the counter. Place one `forest_shop:herbalist` behind it, facing the customers.
  I will handle trades and behavior. Use `your_mods/forest_shop` and the structure ID `forest_shop:cottage`.

## Build and validation

For a playable mod, build the current project and run `validate_mod`.
Require passing validation before delivery or installation.
After changing mod sources or resources, rebuild and validate again.

For standalone artwork, models and structures, use the relevant skill
to check the finished files and previews.
These deliverables require no mod build.

Correct known failures within scope.
Report what was checked and what remains unverified.

## Optional gameplay tests

By default, deliver without launching Minecraft or writing gameplay tests.

Run isolated [behavior checks](../../../docs/behavior-checks.md) when the player requests them.

Use the isolated client and a separate test world.
Keep test files and test worlds outside the player's instance.

After changing only `Behavior.java`, rerun the authorized test directly.

Distinguish setup errors from gameplay failures.
Report the observed behavior and any untested conditions.

## Delivery

For each completed mod or revision, create or update its result page with [mod-page](../mod-page/SKILL.md).

Collect the deliverables from the relevant skills.
Include the finished files, editable sources and applicable preview cards.

Link the result page and finished deliverables in chat.
Explain how to use the work and identify any unverified behavior.

Delivery does not require installation or import.

## Installation and import

Install or import only when the player explicitly requests or approves that action.
Use existing authorization for the current request.
Do not ask again when the player has already authorized the action.

For mod installation, use [mod-installer](../mod-installer/SKILL.md).

For structure import, use [world-structure](../world-structure/SKILL.md).
Identify the target world before changing its files.
Explain potential block replacement before placing a structure.

Report installation, import, loading and gameplay results separately.
