---
name: block-model
description: "Use for creating, previewing or revising static Minecraft block models, decorative objects and their item forms."
---

# Static models

Match the player's silhouette, proportions, materials and viewing direction.
Delegate the model and its matching textures together to `artist-3d` with `subagent`.
Let the artist choose the geometry and texture design.
For format questions, see [models and textures](../../../docs/INDEX.md#textures-and-models) and [local previews](../../../docs/art/models.md).
Keep editable geometry in the project's model JSON. Give parts recognizable names for player feedback.

For revisions, reread the model and its textures. Match comments to the named part or face.
Preserve unrelated changes, including edits the player saved in the editor.
When extending a part, preserve the texture density on its sides.

## Review and delivery

Check the shape and material placement. The artist chooses how to preview the model. You can use `preview_model` for the player's preview.
A preview shows local assets. It cannot establish in-game behavior.
For a model request, deliver the artwork. For a playable mod, use [mod-creator](../mod-creator/SKILL.md) for integration.

Show a preview of each finished model. Link its editable JSON in chat and on the [result page](../mod-page/SKILL.md).
Use the player's language for the link labels. The preview returns both link formats.
Link the result page in chat too. Keep the links current after revisions.
