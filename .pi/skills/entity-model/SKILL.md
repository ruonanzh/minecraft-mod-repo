---
name: entity-model
description: "Use for mob, pet or NPC shapes, bones, motion and revisions to editable Blockbench entity models."
---

# Entity models and motion

Briefly describe the requested appearance and movement to `entity-artist`. Include confirmed choices and shared resource IDs.
Keep the skin, model and motion with the same artist. Let the artist choose how to make and preview them.
Prefer existing models, bones and animations when they fit the request.
For vanilla attachments, inspect the parent bones with `find_game_asset` and `entity_model`.
Use `preview_model` with `entity` and `attachTo` to see the attachment on the [vanilla model](../../../docs/entities/models.md#vanilla-attachments).
Check the fit and proportions in the default pose.
For skin changes on an existing body, see [entity textures](../entity-texture/SKILL.md).

For custom parts or actions, see [models and animations](../../../docs/entities/models.md).
The [pond duck example](../../../reference/INDEX.md#pond-duck) shows how to paint cube faces, connect bones and animate a mob.
Preserve player changes to the source, skin and other clips when revising a part.
For a playable mob, connect movement and action triggers to its behavior.
Keep gameplay and registration separate from the exported model.

## Review and delivery

Look for the requested silhouette and movement. Check how moving parts meet and where the feet touch the ground.
`preview_model` can show one pose or a sequence. Use `out` to save the returned PNG for the player.
Use [`poseBounds`](../../../docs/entities/models.md#measure-and-compare-poses) to measure a part across poses. Use `preview_model` with `compare` to see two drafts at the same scale.
An offline preview cannot confirm movement in the game.
For custom models, include the editable `.bbmodel` and motion previews in chat and on the [result page](../mod-page/SKILL.md).
Link the same `.bbmodel` in both places. The viewer opens that file for playback and comments.
For a pose comment, pass the selected clip, time, bone and view to the artist with the player's request.
For gameplay checks and delivery, follow [mod-creator](../mod-creator/SKILL.md).
