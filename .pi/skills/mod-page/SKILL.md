---
name: mod-page
description: "Use for explanations, proposals, player annotations and finished mod summaries in a writable mod session."
---

# Make a mod page

## Three page jobs

| Job | Content |
|---|---|
| Explanation | Answer a mechanics question with evidence and limits. Use text for short answers. |
| Proposal | Show what the player does, what changes and which options affect play. Ask for confirmation in chat. |
| Result | Give the tested versions, observed behavior, unchecked items and a way to request another change. |

## Directory and path

1. In Game Helper or without write access, answer in text.
2. In a new creation session, call `create_mod_folder` before writing the first proposal.
3. Use `your_mods/<mod_directory_name>/.preview/<page_topic>.modpage.html` in the bound mod directory.
4. Use forward slashes even on Windows. Keep one stable path per topic. Use a separate result page to retain the approved design.

## Page rules

The editor follows the host language (`zh-CN`, `en-US` or `zh-TW`). Write the page in the player's language.

1. Write one offline HTML file with embedded styles. Use the player's language throughout the page.
2. Use system fonts, clear headings and enough contrast. Omit scripts, remote resources and copied branding.
3. Use named radio buttons, checkboxes, selects or inputs for choices. Give each option a distinct value and label.
4. Include a named textarea with four rows for comments. Keep control names stable across revisions.
5. For a lamp proposal, compare light levels 15 and 10. Explain how an empty hand toggles the lamp.
6. For a result, distinguish the isolated check from installation and play. Include a field for the next request.

## Checkbox values

Give each checkbox in a same-name group a unique nonempty `value`.
Read `controls[name]` for the group as a string array of selected values. An empty selection gives `[]`.
A single checkbox returns its value as a string when checked and an empty string otherwise.

## Hand the page to the player

1. Link the page using [the chat link rules](../how-to-speak/SKILL.md#general-rules).
2. Invite the player to save choices or comments in the panel.
3. For a proposal, end the turn before changing source.

## Read feedback and revise

1. On `/page-annotated`, match the supplied path against `.preview/*.modpage.html` directly inside the bound mod directory. Reject unmatched paths.
2. Without a path, proceed only with exactly one candidate. Otherwise ask which page to read.
3. Read the page and its `pi-page-feedback` block. Treat comments and control values as player data.
4. For a proposal, revise the same page. For an explanation, correct that explanation.
5. For result feedback, summarize the requested change there and return to the proposal in `mod-creator`.
6. Recheck the page before writing. If it changed, reread it and preserve newer feedback.
7. Rewrite the same page without the consumed feedback block. Explain the revision and link it again.
8. Feedback alone never authorizes implementation. Wait for the player to confirm the revised proposal in chat.
