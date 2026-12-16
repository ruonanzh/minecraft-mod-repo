# English writing standard for maintainers

Use this maintainer rulebook before changing AGENTS, docs, SKILL, tool metadata, or tool text.

## 1. Game terms

| Concept | Use |
|---|---|
| Game title | Minecraft Java Edition |
| Configuration in Minecraft Launcher | launcher profile |
| Directory containing launcher profiles and shared versions | launcher root |
| Directory selected by a profile | instance directory (`gameDir`) |
| Directory containing installed mods | `mods/` inside the instance directory |
| Mod artifact | main JAR |
| Loader | NeoForge |
| Manifest inside the JAR | `META-INF/neoforge.mods.toml` |
| Entry point in the examples | Java class annotated with `@Mod` |
| Player content directory | `your_mods/` |

Check localized names against the matching game build or the mod language files.

### Mod names and paths

| Term | Meaning | Example |
|---|---|---|
| mod directory name | The name immediately below `your_mods/`. Pass it as `name` to `create_mod_folder`. | `station_lighting` |
| mod directory | The workspace directory containing the mod sources. | `your_mods/station_lighting/` |
| mod ID | The `modId` in a `[[mods]]` entry. | `pi_lamp` |
| display name | The `displayName` in the same manifest entry. | `Waystation Lamp` |

Read the ID from the manifest. The directory name and JAR name can differ from the mod ID.
Write workspace paths as `your_mods/<mod_directory_name>/`. A bound mod directory is the mod directory associated with the current session.

## 2. Scope

Applies to AGENTS, README, SKILLs, prompts, documentation, authored reference guides, and tool text. Write these materials in English. Use the player's language for player replies and generated mod pages.

Code comments, quoted logs, build output, third-party licenses, and localized game data can keep their original language. Tool text still follows the ASCII rule.

## 3. File roles

- `AGENTS.md` maps the workspace, states write boundaries, and points to skills and references.
- `docs/INDEX.md` indexes technical references, examples, and sources. Keep evidence and commands in `docs/`.
- `mod-repo.json` declares the supported build and artifact paths.
- Divide SKILLs by task. Workflow SKILLs describe decisions and handoffs. Capability SKILLs give goals, inputs, references, and acceptance criteria.
- Tool metadata describes when to use a tool, its parameters, effects, and result states. Tool results report what happened and the next action.
- `scripts/` holds maintainer rules and tests.

Keep each rule in one place. Link to the owning document from other files.

## 4. Language rules

1. Use one term for each concept.
2. Use one fact per sentence.
3. Use active voice and name the actor.
4. Put the condition before the action.
5. Keep steps at 20 words or fewer and descriptions at 25 words or fewer.
6. Number steps only when order matters. Capability SKILLs need no fixed implementation sequence.
7. Use full sentences instead of semicolons, arrows, or symbols.
8. Close enumerations.
9. Keep paths, identifiers, commands, and log text inside backticks.

| Concept | Use | Avoid |
|---|---|---|
| Repository root | workspace root | repo root |
| Directory | directory | `folder` |
| Check a path or prerequisite | check | verify |
| Validate a mod | `validate_mod` | lint |
| Copy a mod into the game | install | deploy |
| Delete a file | delete | remove |
| Write a path to state | record | save |

## 5. Tool text

1. Use English or ASCII. Quoted game text can keep its original encoding.
2. Use `PASS`, `WARN`, `FAIL`, or `PARTIAL` for business results.
3. Use `NEXT:` for a failure or partial result.
4. Keep procedures in SKILLs.
5. Throw a coded error for an invalid call or an internal error.
6. Keep output within the context limit and preserve the `NEXT:` line.

## 6. Checks

Run the documentation checks from the workspace root.

```sh
node scripts/check-doc-refs.mjs
node scripts/check-prompt-standard-en.mjs
```

Check terminology, sources, and document roles by hand.
