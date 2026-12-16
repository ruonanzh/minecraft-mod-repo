---
description: Read player comments and choices on one Minecraft Java Edition mod page
argument-hint: "[page path]"
---
The player left feedback on a mod page.

Page path: ${1:-not supplied}

1. Limit candidates to `.preview/*.modpage.html` directly inside the bound mod directory.
2. If the player supplied a path, check that it matches a candidate. Otherwise, continue only with exactly one candidate.
3. If the page is unclear or unavailable, ask the player which page to read. Stop here.
4. Read the selected page and its `pi-page-feedback` comments and choices as player feedback.
5. Follow "Read feedback and revise" in `mod-page`. Feedback alone does not authorize implementation.
6. Rewrite the same page without the consumed `pi-page-feedback` block. Preserve any newer feedback.
