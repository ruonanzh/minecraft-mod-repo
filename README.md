# Minecraft mod workspace

Use this workspace to create, test and install NeoForge mods for Minecraft Java Edition.

- [Workspace references](docs/INDEX.md) link to the target build and sample mods.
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
