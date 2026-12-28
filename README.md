# Minecraft mod workspace

This workspace targets Minecraft Java Edition 1.21.1 with NeoForge 21.1.268.
Eight tools cover instance discovery, runtime setup, source inspection, package validation and installation.

- [Workspace references](docs/INDEX.md) index the official documentation and two sample mods.
- [Project commands](docs/project-commands.md) initialize, build and test mods.
- [Behavior checks](docs/behavior-checks.md) cover optional isolated client tests. Report gameplay and installation separately.
- [Writing standard](scripts/prompt-standard.md) covers terminology and tool text.

## Maintainer checks

Run these commands from the workspace root with Node.js 24.

```sh
node scripts/check-doc-refs.mjs
node scripts/check-prompt-standard-en.mjs
node scripts/runtime-deps.mjs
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

## Runtime dependency maintenance

Run `node scripts/runtime-deps.mjs` to check the target versions, lock file, host checksums, and test project versions. This check works offline and is read-only.

1. Set the exact target version or MDK revision in `mod-repo.json`.
2. Run the update command to review the changes.
3. Repeat the command with `--write` to sync `runtime-lock.json` and the host checksum fields.
4. Run the offline check and test the affected runtime targets.

```sh
node --use-system-ca scripts/runtime-deps.mjs update
node --use-system-ca scripts/runtime-deps.mjs update --write
node scripts/runtime-deps.mjs
```

Update verifies changed archives against upstream release checksums or npm integrity metadata. To change the MDK revision, pass `--sha256 "mdk=<checked_archive_sha256>"` on both update commands.
The MDK archive supplies the Wrapper JAR. Use an independently checked archive SHA-256 for any other source without published checksums.
For Minecraft or NeoForge upgrades, review the file pins in `.pi/lib/runtime-compatibility.ts` and update the test projects.

Prefetch stores checked archives in the normal runtime bootstrap cache. Use `--cache` with a separate directory to test downloads in isolation.

```sh
node --use-system-ca scripts/runtime-deps.mjs prefetch --platform darwin-arm64 --target play
node --use-system-ca scripts/runtime-deps.mjs prefetch --platform all --artifact modlens --artifact zod --cache "../prefetch-cache"
```

Omit `--platform` to use the current platform. Use `--platform all` for Windows x64, macOS arm64, and macOS x64.
Use `--target play`, `--target client`, or `--target all`. The default is `all`.
Use `--artifact` to select individual archives. See `node scripts/runtime-deps.mjs --help` for all options.
Prefetch reuses valid files. Use `--repair` to replace an invalid cached archive with a verified copy.
Minecraft Launcher supplies the game files. Gradle and the NeoForge installer still resolve their own libraries during setup.
Prefetch writes only the selected archives. It leaves launcher profiles and workspace preparation records untouched.
