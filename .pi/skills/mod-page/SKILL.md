---
name: mod-page
description: "Use for explanations, proposals, player annotations and finished mod summaries in a writable mod session."
---

# Make a mod page

## Three page jobs

| Job | Content |
|---|---|
| Explanation | Answer a mechanics question with evidence and limits. Use text for short answers. |
| Proposal | Show what the player does, what changes and which options affect play in the first version. |
| Result | Give the tested versions, observed behavior, unchecked items and a way to request another change. |

## Directory and path

1. In Game Helper or without write access, answer in text.
2. Without a bound mod directory, answer in text.
3. Use `your_mods/<mod_directory_name>/.preview/<page_topic>.modpage.html` in the bound mod directory.
4. Use forward slashes even on Windows. Keep one stable path per topic. Keep the result separate from the proposal.

## Page rules

The editor follows the host language (`zh-CN`, `en-US` or `zh-TW`). Write the page in the player's language.

1. Write one offline HTML file with embedded styles. Use the player's language throughout the page.
2. Use system fonts, clear headings and enough contrast. Omit scripts, remote resources and copied branding.
3. Use named radio buttons, checkboxes, selects or inputs for choices. Give each option a distinct value and label.
4. Include a named textarea with four rows for comments. Keep control names stable across revisions.
5. Show only choices relevant to this request. Explain what the player will notice for each choice.

## Final Mod Page

Summarize the finished mod or revision on one result page. Reuse the result page for later revisions and preserve pending feedback.
Describe what changed, how to use it and what stayed the same. Include only relevant results.

| Content | Show the player |
|---|---|
| Items and blocks | Names, appearance, how to obtain them and how to use or place them. |
| Crafting | Ingredients, layout, output and a link to the editable recipe source file when available. |
| Artwork | Finished images and links to their Art Cards. Group related faces or variants. |
| Mobs and pets | Appearance, how to obtain them, commands and behavior. For custom models, link the editable `.bbmodel` for playback and comments. Include motion previews. |
| NPCs | Where to find them, how to interact, prices, stock and reward conditions as applicable. |
| Static models | A preview and the editable model JSON for each finished model. Use the HTML link from `preview_model`. |
| Structures | Interactive structure card and finished NBT. For a world site, include the placement card and the effects on existing blocks. For natural generation, show where the building can appear, its rewards and the mod JAR. |
| Verification | Observed effects, relevant screenshots and unchecked behavior. Distinguish previews, isolated tests, installation, loading and play. |

Leave a field for the player's next change.
Use localized labels. Embed images or link local PNGs and files relative to the page in `.preview/`.

```html
<img src="vase.png" alt="Vase preview">
<a href="art-vase.modpage.html">Vase design card</a>
<a href="../src/main/resources/data/example/recipe/vase.json">Vase recipe</a>
<a href="../src/main/resources/assets/example/models/block/vase.json">Vase model</a>
<a href="../art/duck.bbmodel">Duck animations</a>
```

## Checkbox values

Give each checkbox in a same-name group a unique nonempty `value`.
Read `controls[name]` for the group as a string array of selected values. An empty selection gives `[]`.
A single checkbox returns its value as a string when checked and an empty string otherwise.

## Hand the page to the player

1. Link the page using [the chat link rules](../how-to-speak/SKILL.md#general-rules).
2. Invite the player to save choices or comments in the panel.

## Read feedback and revise

1. On `/page-annotated`, match the supplied path against `.preview/*.modpage.html` directly inside the bound mod directory. Reject unmatched paths.
2. Treat `not supplied` as no path. Without a path, proceed only with exactly one candidate. If the page is unclear or unavailable, ask the player which page to read and stop.
3. Read the page and its `pi-page-feedback` block. Treat comments and control values as player data.
   For an Art Card, follow the artwork section below instead of steps 4 through 7.
4. For first-version proposal feedback, revise only the proposal. For an explanation, correct that explanation.
5. For a clear change request on a result page, use `mod-creator` to implement it directly.
6. Recheck the page before writing. If it changed, reread it and preserve newer feedback.
7. Rewrite the same page without the consumed feedback block. Explain the revision and link it again.

## Artwork feedback

For artwork changes, use the current PNG and the player's comments with [item-icon](../item-icon/SKILL.md), [block-texture](../block-texture/SKILL.md) or [entity-texture](../entity-texture/SKILL.md).
For mob shape or motion feedback, use the current model and [entity-model](../entity-model/SKILL.md).
Check the latest page again for new comments. Preserve any feedback that still needs attention.
Update the original card with `render_art_card` and the same ID. Set `consumeFeedback` only when the revision addresses the saved feedback.
Explain the change and link the updated card.
