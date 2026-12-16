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
