# Vanilla textures and color changes

## Local lookup

`find_game_asset` reads the Minecraft Java Edition client selected by the workspace.
It never downloads the client, languages or resource packs.
English names come from the client. Simplified Chinese names require the local language file in the launcher assets.
The vanilla result does not include active resource pack or mod overrides.

| Action | Inputs and results |
| --- | --- |
| `search` | A name or texture key in `query`, or a directory in `type`. By default, the tool returns up to 12 ranked matches with a preview. Set `preview: false` for up to 20 text-only matches. |
| `info` | A texture `key`. Returns dimensions, names, related model keys and the presence of a metadata file. |
| `model` | An item or block model `key`. Returns parent references, texture slots, element faces, tint indices, variant models and overrides. |
| `preview` | One to 12 distinct texture `keys`. Returns a numbered sheet and matching item positions. |
| `extract` | One texture `key`. Returns the original PNG path in `items[0].png`. |
| `batch` | One to 200 distinct texture `keys`. Returns paths in the same order, up to 64 MiB per batch. |

Search, info, model and preview work without a mod directory. Extraction needs a bound mod.
The source copies live in `.preview/vanilla/<version>/` in that mod.
Identical copies are reused. A conflicting edited file is left intact.
A matching `.png.mcmeta` file travels with its PNG.

A model key and a texture key can differ. For example, `item/oak_log` inherits a block model.
Its end faces and bark use separate textures. An item can also use several layers or select a different model at runtime.
A block state with several models lists alternatives. Inspect the model for the state you need.
Face directions describe model space before block state rotation. A raw texture does not include biome tint or lighting.
Missing slots and built-in renderers can require a code lookup.

```js
const options = await tools.find_game_asset({action:"search", query:"橡木原木", type:"block"});
text(options.items);
const log = await tools.find_game_asset({action:"model", key:"block/oak_log"});
text(log.textures);
const keys = [log.textures.side, log.textures.end];
const sheet = await tools.find_game_asset({action:"preview", keys});
image(sheet.image);
text(sheet.items);
```

## Local edits

`process_2d_asset` accepts source, mask and output paths relative to the mod or workspace.
A separate output keeps the source intact. Reusing an output name replaces that output.
The result includes paths, dimensions and the number of changed pixels.
Each output keeps the original alpha and canvas size. Fully transparent pixels are skipped.

| Choice | Effect |
| --- | --- |
| `mode: "map"` | Replace exact RGB colors in `map`. Other colors stay intact. |
| `mode: "hue"` | Apply the hue of a non-gray `targetColor`. Keep lightness, saturation and neutral pixels. |
| `mode: "gradient"` | Map brightness through two or more `gradient` colors from dark to light. This also colors gray materials. |
| `mask` | A PNG of the same size. Nonzero alpha selects pixels. Transparent regions stay unchanged. |
| `outline` | Darken visible edge pixels inside the shape. Adaptive preserves more brightness in thin details. Uniform uses one shading factor. |

An outline can introduce seams on tiled blocks. A mask limits the edit without defining a new silhouette.
A standalone `outline` action defaults to adaptive at half strength. A recolor job can also specify an outline.
`outlineStrength` ranges from 0 (no shading) to 1 (full shading). The default is 0.5 for both outline styles.
The tool returns the processed image as a preview. A batch preview shows the first 12 outputs in job order.
In Code Mode, use `text(result.message)` and `image(result.image)`. The full list of results is in `result.items`.
For animation strips the metadata defines frame edges. The preview sheet shows the whole strip.

```js
const src = await tools.find_game_asset({action:"extract", key:"item/apple"});
const source = src.items[0].png;
const ready = await tools.process_2d_asset({
  action:"batch",
  jobs:[
    {source, out:".preview/green.png", mode:"hue", targetColor:"#72AF43"},
    {source, out:".preview/blue.png", mode:"gradient", gradient:["#152D56","#66BCED","#FAFCFF"]}
  ]
});
text(ready.message);
image(ready.image);
```

A batch accepts up to 200 jobs and 16,777,216 source pixels in total.
Outputs must be distinct from each other and from every source and mask.
Input errors prevent the batch from starting its writes. An I/O error during writing can leave earlier outputs in place.
The tools do not install textures, update model references or publish Art Cards.
