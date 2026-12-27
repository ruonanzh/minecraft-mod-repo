---
name: block-model
description: "Use for creating, previewing or revising static Minecraft block models, decorative objects and their item forms."
---

# Static models

Match the player's silhouette, proportions, materials and viewing direction.
Choose how to build the geometry. Reuse a suitable parent or write the elements directly.
For format questions, see [models and textures](../../../docs/INDEX.md#textures-and-models) and [local previews](../../../docs/art/models.md).
Keep editable geometry in the project's model JSON. Give parts recognizable names for player feedback.

Keep texel density consistent across faces and parts so each material's grain appears at the same scale throughout the model.
Match UV regions to face dimensions to avoid stretching or compressing the full texture over faces of different sizes.

For revisions, reread the model and its textures. Match comments to the named part or face.
Preserve unrelated changes, including edits the player saved in the editor.
When extending a part, preserve the texture density on its sides.

## Review and delivery

Inspect the shape and material placement with `preview_model`. Choose additional views when a detail is hidden.
A preview shows local assets. It cannot establish in-game behavior.
For a model request, deliver the artwork. For a playable mod, use [mod-creator](../mod-creator/SKILL.md) for integration.

Link each finished model JSON in chat and on the [result page](../mod-page/SKILL.md).
Use the player's language for the link labels. The preview returns both link formats.
Link the result page in chat too. Keep the links current after revisions.
