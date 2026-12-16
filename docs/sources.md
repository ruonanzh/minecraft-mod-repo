# Source inventory

## Shared implementation

The paths in the table refer to files at the listed source revisions.
All shared implementation files below keep their original paths.

| Source | Revision | Files |
|---|---|---|
| AOTA | `4d2fb22d31665beec1c7efb7423c2751dc603eec` | `.pi/lib/download-body.ts` and `scripts/test-asset-download.mjs` |
| AOTA | Same revision | `scripts/dev-harness.mjs` |
| STS2 | `6a9e4117648136682a566e1c5549617372ebd4d8` | `.pi/lib/bound-mod.ts` and `.pi/lib/proc.ts` |
| STS2 | Same revision | `scripts/extension-test-stubs.mjs` |

The download helper buffers bounded responses in memory. The Gradle distribution exceeds the exported 128 MiB limit.
A1 uses a separate streaming download path for large toolchain archives.
The Bun development harness writes module stubs in the current directory. It supplies only the working directory as the tool context.
The Node test stubs resolve the two host modules during a test import.

## Adaptations

The AOTA manifest structure now describes a Java JAR and a profile-specific installation directory.
The ignore rules exclude local state, Gradle output, and game data.
The hooks list only the checks present here. The TypeScript project covers shared code, extensions, and tools.
The documentation checks cover Java and resource paths. The writing standard uses Minecraft terms.

The project structure follows the host workspace contract in `pi-desktop` at `26eb131ff4ca9d1431af3ecb6419da54934d5009`.
The host creates `your_mods/` after download. This repository contains no player projects.

## Local source examples and pins

The Hello Pi and Waystation Lamp examples come from the original local prototypes for this game and loader build.
Hello Pi contributes its Java source. Waystation Lamp contributes Java source, its manifest, and original resources.
The examples exclude generated binaries, development caches, and game files.

[The manifest](../mod-repo.json) records SHA-256 digests of the locally inspected installer, Gradle distribution, wrapper JAR, and MDK archive.
The MDK revision identifies the source tree. The archive digest covers the downloaded ZIP bytes.

## A1. Launcher binding and runtime

The source revisions match the inventory above unless a row names a different revision.

| Source | Files | Changes and reasons |
|---|---|---|
| AOTA | `.pi/lib/game-paths.ts`, `.pi/extensions/try-set-game-dir.ts`, `.pi/extensions/set-game-dir.ts`, `.pi/extensions/check-game-paths.ts`, `scripts/test-game-paths.mjs` | Preserve local state merging and path checks. Track the launcher root and instance separately. Reject ambiguous profiles and changed bindings. |
| AOTA | `.pi/extensions/runtime-check.ts`, `.pi/extensions/runtime-install.ts`, `.pi/lib/runtime.ts`, `scripts/test-runtime.mjs`, `.pi/skills/setup-workspace/SKILL.md` | Share checks between setup and status. Replace the Steam loader steps with independent play and development checks. Test rollback in temporary directories. |
| STS2 | `.pi/lib/proc.ts` | Keep asynchronous execution and serialization. Add bounded process output, cancellation and process tree cleanup for long tasks. |
| Desktop host | `extensions/game-helper-guard.ts`, `src/main/toolchains/secure-extractor.ts` | Match the helper marker and reject writes in helper sessions. Apply archive path and size checks. The extension cannot rely on the host's private archive dependencies. |
| Depersonalization `69f7782` | `depersonalization-mod-repo/.pi/lib/profile-localization-workbook.ts` | Reuse the ZIP writer in tests. The runtime reads individual classic ZIP entries with Node zlib, bounds and CRC checks. |
| Local prototypes, 2026-12-16 | `setup.ps1`, `fetch.mjs`, `bind.mjs`, `setup-dev.ps1` | Move installer staging, digest checks, launcher backups and MDK preparation into TypeScript. Use platform paths and keep game files outside the workspace. |

[Adoptium release metadata](https://api.adoptium.net/v3/assets/latest/21/hotspot) supplied the Temurin `21.0.13.1+2` download addresses, sizes and SHA-256 values on 2026-12-16.
The release pins in `.pi/lib/runtime-java.ts` cover Windows x64 and macOS x64 and arm64.
The runtime checks local Java first. It uses the JDK archive only when required.
The optional `MINECRAFT_BOOTSTRAP` directory can supply existing MDK and Gradle archives. Both still need the pinned digests.
The downloader in `.pi/lib/runtime-files.ts` streams to temporary files and checks size and digest before publication.
The launcher keeps existing files when their digests conflict. Setup checks the published runtime before activating a planned binding.

## A2. Project, inspection and installation

The AOTA and STS2 revisions are the ones in Shared implementation.
The following files supplied workflow and test patterns. The implementation targets Java and NeoForge.

| Source | Reference paths | Adaptation |
|---|---|---|
| AOTA | `.pi/extensions/inspect-game-code.ts`, `scripts/test-inspect-game-code.mjs` | Keep translation, search and bounded reads. Query local archives through `tools/inspect-game/query.mjs`. |
| STS2 | `sts2-mod-repo/.pi/extensions/inspect-game-api.ts`, `.pi/extensions/mod-lint.ts`, `.pi/lib/mod-deps.ts`, `sts2-mod-repo/scripts/test-mod-install-deps.mjs` | Query Java members. Report build errors separately from artifact validation. Check NeoForge dependency ranges. |
| AOTA | `.pi/extensions/mod-lint.ts`, `.pi/extensions/mod-install.ts`, `.pi/lib/mod-identity.ts`, `.pi/lib/mod-artifacts.ts`, `.pi/lib/mod-installation.ts`, `aota-mod-repo/scripts/test-mod-install.mjs` | Replace patch directories with a single main JAR. Check ownership against the receipt and digest before replacement or deletion. |
| AOTA and STS2 | AOTA `aota-mod-repo/tools/headless-test/run.mjs` and `aota-mod-repo/scripts/test-headless-test.mjs`. STS2 `sts2-mod-repo/tools/headless-test/run.ts` | Keep a project argument and isolated runs. Use Node argument parsing and the shared process helper in the development workflow. |
| Local prototypes, 2026-12-16 | `setup-dev.ps1`, `build.ps1`, `acceptance/`, `world-check/` | Split initialization, Gradle builds and client checks in `tools/mod-dev/run.ts`. Test the release JAR with separate probes in `tools/client-check/`. |

The manifest reader uses [smol-toml](../THIRD_PARTY_LICENSES.md) from AOTA's `vendor/smol-toml/`.
The checks use the pinned MDK and JDK 21. Test output stays in the mod directory.

## A3. Player workflow

Use the AOTA, STS2 and desktop host revisions listed above.

| Source | Paths | Adaptation |
|---|---|---|
| AOTA | `.pi/skills/mod-creator/SKILL.md`, `.pi/skills/mod-page/SKILL.md`, `.pi/skills/mod-installer/SKILL.md`, `.pi/skills/how-to-speak/SKILL.md` | Keep read-only research, proposal approval, same-page revisions, restart checks and evidence reporting. Replace the original loader and examples. |
| STS2 | Same skill paths | Separate build diagnostics from validation. Deliver a localized result page and invite another change in the same project. |
| Desktop host | `extensions/mod-guard.ts`, `src/agent-host/desktop-session-tools.ts`, `src/agent-host/toolchain-bash.ts` | Bind before writing. Run Node commands from the workspace root using the session shell. |
| STS2 | `sts2-mod-repo/editors/sts2_mod_page/`, `scripts/test-mod-page.mjs` | Adapt the offline editor and three interface languages. Protect unsaved drafts on external updates. |
| AOTA | `aota-mod-repo/editors/aota_mod_page/editor.js`, `.pi/prompts/page-annotated.md`, `scripts/test-mod-page.mjs` | Escape feedback in HTML and scope page selection to the bound project. |

The workflow test uses the same scenario parser as the client runner.
It checks the documented arguments without launching the game.

## Single-player examples

Use the AOTA and STS2 revisions listed above.

- AOTA supplies the PNG codec in `aota-mod-repo/.pi/lib/art-png.ts`. Its `aota-mod-repo/scripts/test-static-art.mjs` informs opacity checks.
- STS2 supplies the pixel comparison approach in `sts2-mod-repo/scripts/pi-lib/png.test.mjs`.
- The lamp retains pixel dimensions and alpha. The tint skips portrait cropping and alpha conversion.
- The four specialist workflows use the proposal and revision rules from the player workflow above.
