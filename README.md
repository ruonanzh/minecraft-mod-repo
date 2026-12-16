# Minecraft mod workspace

This workspace targets Minecraft Java Edition 1.21.1 with NeoForge 21.1.268.
Eight tools cover instance discovery, runtime setup, source inspection, package validation and installation.

- [Workspace references](docs/INDEX.md) index the official documentation and two sample mods.
- [Project commands](docs/project-commands.md) initialize, build and test mods.
- [Behavior checks](docs/behavior-checks.md) cover GameTest, the hidden client and installation evidence.
- [Writing standard](scripts/prompt-standard.md) covers terminology and tool text.

## Maintainer checks

Run these commands from the workspace root with Node.js 24.

```sh
node scripts/check-doc-refs.mjs
node scripts/check-prompt-standard-en.mjs
node --test scripts/test-shared.mjs scripts/test-asset-download.mjs scripts/test-workspace.mjs
```

The pre-commit configuration in `lefthook.yml` uses those same checks.
Run the complete local test suite separately. The recipe editor UI check needs Chrome and the sibling `pi-desktop` development dependencies.

```sh
node --test "scripts/test-*.mjs" "tools/client-check/*/verify.test.mjs"
```
The separate type check uses the installed dependencies of a sibling `pi-desktop` checkout.

```sh
node ../pi-desktop/node_modules/typescript/bin/tsc -p scripts/tsconfig.json --noEmit
```

The checks run locally without launching Minecraft. No game installation is required.
