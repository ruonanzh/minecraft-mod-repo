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
Large toolchain archives will need a separate streaming download path.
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
