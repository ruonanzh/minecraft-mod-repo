# Static Java models

For mobs with bones or animation clips, see [entity models](../entities/models.md).

Model files live under `src/main/resources/assets/<namespace>/models/` in the mod directory.
A local parent can supply elements. A child can override textures.
The resource `example:block/clay` resolves to `assets/example/textures/block/clay.png` for textures.
For models, it resolves to `assets/example/models/block/clay.json`.

The editor and preview share a renderer for static elements and local PNGs.
They do not read the game archive. Missing textures appear as a checkerboard.
The editor uses each element's optional `name` as its part label. Unnamed parts display their position in the list.
An annotation identifies the element index, bounds, viewing angle and selected face, when present.
A model with only a generated item layer or a special renderer has no editable cuboid geometry.
For the game format, see [Model JSON](../wiki/neoforged/versioned_docs/version-1.21.1/resources/client/models/index.md).

## Size and texture density

One block spans 16 model units. A complete texture spans 16 UV units on each axis.
For a 16 by 16 texture, a side eight units wide with eight UV units displays one pixel per unit.
When the editor resizes a part, adjacent faces keep their original density. The end faces retain their crops.
A crop can shift at a texture boundary. The editor stops a resize that needs more than one texture width or height.

## Local preview

`preview_model` returns a PNG in memory. Set `out` to save the same image, for example `out: ".preview/model.png"`.
The path can start at the bound mod or the workspace root. The saved path appears in `result.out`.
The default sheet shows perspective, front, side and rear oblique views.
A single view can show the underside. Both the tool and CLI return chat and result page links to the model JSON.
The optional `focus` parameter matches part of an element's `name` without regard to case.
Each view centers all matches together and shows nearby geometry. Other parts can still obscure the selection.
For example, `focus: "handle"` or CLI `--focus handle` frames both `Handle_left` and `handle_right`.
The chat link starts at the workspace root. The HTML link starts at the page in `.preview/`.

From the workspace root, the following CLI example writes a PNG to an existing preview directory.

```sh
node tools/model/preview.ts your_mods/pottery/src/main/resources/assets/example/models/block/vase.json --view bottom --name "Vase model" --out your_mods/pottery/.preview/base.png
```

The optional `--out` path names the preview PNG. It does not change the model link.
