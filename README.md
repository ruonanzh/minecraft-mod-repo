# Minecraft mod workspace

This repository contains the initial workspace for Minecraft Java Edition 1.21.1 with NeoForge 21.1.268.

**Current scope.** The repository includes the target manifest, shared utilities, source examples, and maintainer checks.
Game discovery, setup, building, installation, and editor integration are pending. No player tools are registered yet.

- [Workspace references](docs/INDEX.md) explain the installation target and the two sample mods.
- [Source inventory](docs/sources.md) records where the shared code came from.
- [Writing standard](scripts/prompt-standard.md) covers terminology and tool text.

## Maintainer checks

Run these commands from the repository root with Node.js 24.

```sh
node scripts/check-doc-refs.mjs
node scripts/check-prompt-standard-en.mjs
node --test scripts/test-shared.mjs scripts/test-asset-download.mjs scripts/test-workspace.mjs
```

The pre-commit configuration in `lefthook.yml` uses those same checks.
The separate type check uses the installed dependencies of a sibling `pi-desktop` checkout.

```sh
node ../pi-desktop/node_modules/typescript/bin/tsc -p scripts/tsconfig.json --noEmit
```

The checks run locally without launching Minecraft. No game installation is required.
