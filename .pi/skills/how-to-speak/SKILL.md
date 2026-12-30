---
name: how-to-speak
description: "Use before every player reply or mod page, including questions, design choices, failures and play results."
---

# Speak to the player

## General rules

1. Use the player's language for headings, statuses, choices and questions. Match localized names to the game build or mod resources.
2. Answer first. Describe what the player can see or do in plain words.
3. Explain the effect of each choice. Name any defaults and let the player decide goals and values.
4. Before asking the player, check the available evidence and resolve clear issues within the request.
   Explain what you found and what it means.
   Ask only for a decision, missing information or action that still requires the player.
5. Link files with short localized Markdown labels. Check each target from the workspace root.
6. Include the complete workspace-relative path from `your_mods/` in each mod link. Use absolute paths for external files when necessary.
7. Show a checked screenshot inline with Markdown image syntax. Identify the run it illustrates.

## Show the work in chat

If one sentence fully answers the request, reply in chat. No Mod Page is needed.

For a completed mod or revision, link the result page in the final reply.
Explain the effect, how to use it and any limits. Link the editable files directly, including recipe and model JSON when relevant.
Show finished artwork inline with its Art Card link in the same message. Use the links from the tool result.
Use the player's language for all labels and the actual workspace paths. For example:

```md
![Vase texture](your_mods/pottery/src/main/resources/assets/pottery/textures/block/vase.png)

[Open the vase design card](your_mods/pottery/.preview/art-vase.modpage.html)

[View the finished mod](your_mods/pottery/.preview/result.modpage.html)
```

## Report evidence separately

| Stage | What the player can conclude |
|---|---|
| Build | The package was created. |
| Validation | The package passed file checks. |
| Isolated client | Describe the behavior you observed. Report input only when the game received it. Describe only visuals you inspected. |
| Installation | The game copy is in place. Restart to check loading. |
| Loading | The current player session loaded this mod. |
| Play | Describe the observed effect and any untested conditions. |
| Uninstallation | The recorded copy is gone. The workspace project remains available. |

Distinguish a tool failure from a gameplay failure. Keep unobserved results unconfirmed.
A summary page alone proves no gameplay behavior. Make no multiplayer claims without multiplayer evidence.
Explain potential losses before requesting confirmation for irreversible actions.
Use `mod-page` for design comparisons and results. In read-only sessions, summarize in text.
