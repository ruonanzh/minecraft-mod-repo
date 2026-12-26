# Runtime dependencies

Setup prepares the player instance, the GameTest development environment and the hidden client development tools.
The [workspace manifest](../mod-repo.json) pins Minecraft Java Edition 1.21.1, NeoForge 21.1.268, JDK 21, Gradle 9.2.1 and ModDevGradle 2.0.150.

## Minecraft Launcher files

Minecraft Launcher supplies the vanilla version manifest, client JAR and game assets.
Setup reads `versions/1.21.1/1.21.1.json` and `versions/1.21.1/1.21.1.jar` under the selected launcher root.
`check_game_paths` checks the client size and SHA-1 against the manifest. The runtime tools also check the pinned client.
Builds use the local client JAR when NeoForm creates development artifacts. The Gradle integration points client runs to the launcher root's `assets/` directory.
If the client JAR, manifest or assets need repair, use Minecraft Launcher.
See the [launcher path checker](../.pi/lib/game-paths.ts), [launcher input handoff](../.pi/lib/launcher-game.ts) and [Gradle asset integration](../.pi/lib/launcher-game.init.gradle).

Setup can record a plan for an independent instance before it exists.
Play installation can create that instance and its `mods/` directory, add a launcher profile and publish NeoForge runtime files under the launcher root.
The installer stages its changes, checks the files and backs up the launcher profile file before adding a profile.
The instance directory is separate from the shared launcher root. Select an existing instance by launcher profile file and key.
See the [play installer](../.pi/lib/runtime-play.ts) and [profile transaction](../.pi/lib/runtime-recovery.ts).

## Downloads and cache

The tools keep the build cache below the user's home directory.

```text
~/.gamer-agent-pi/decompiled/minecraft-mod-repo/mc-1.21.1-neo-21.1.268-mdg-2.0.150/
```

| Dependency | Source and owner | Local files |
|---|---|---|
| Java 21 for play and JDK 21 for development | Setup reuses compatible Java or fetches [Eclipse Temurin 21.0.13.1+2](https://github.com/adoptium/temurin21-binaries/releases/tag/jdk-21.0.13.1%2B2). The fallback covers Windows x64, macOS x64 and macOS arm64. | The fallback archive and extracted JDK are under `bootstrap/`. A compatible local installation can stay in place. |
| NeoForge 21.1.268 for play | The pinned installer comes from [NeoForge Maven](https://maven.neoforged.net/releases/net/neoforged/neoforge/21.1.268/). Setup reads the installer manifests for library URLs and hashes. | Setup reuses verified launcher libraries or stages downloads from `bootstrap/cache/`. It publishes the ready files under the launcher root. |
| NeoForge MDK and Gradle Wrapper | Setup fetches [the pinned MDK revision](https://github.com/NeoForgeMDKs/MDK-1.21.1-ModDevGradle/tree/6440947d1b46d8eab8a29258ab3be4d3bbf43caf) from GitHub. It checks the archive and the Wrapper JAR inside it. | The MDK archive is under `bootstrap/`. |
| Gradle 9.2.1 | Setup fetches the [Gradle distribution](https://services.gradle.org/distributions/gradle-9.2.1-bin.zip). It can retry at [the Gradle download host](https://downloads.gradle.org/distributions/gradle-9.2.1-bin.zip). | The distribution ZIP is under `bootstrap/`. The Wrapper uses that ZIP and writes its cache under `gradle-home/`. |
| ModDevGradle 2.0.150, NeoForge userdev 21.1.268 and GameTest dependencies | Gradle resolves its modules through the project repositories. Those include NeoForge Maven, Maven Central and the Gradle Plugin Portal. | Gradle uses `gradle-home/caches/modules-2/`. GameTest checks include the Netty native epoll 4.1.97.Final POM and both Linux classifier JARs. |
| NeoForm Runtime 2.0.31 and its inputs | ModDevGradle invokes NeoForm. Development metadata lists the Mojang server JAR and client and server mappings. NeoForm resolves binarypatcher 2.1.2 from NeoForge Maven. | NeoForm uses a launcher-specific cache under `gradle-home/caches/`. Play setup can also cache Mojang client mappings under `bootstrap/cache/`. |
| ModLens MCP 1.6.30 and Zod 3.25.76 | Setup fetches the pinned [ModLens MCP](https://registry.npmjs.org/@creeperhost/modlens-mcp/-/modlens-mcp-1.6.30.tgz) and [Zod](https://registry.npmjs.org/zod/-/zod-3.25.76.tgz) archives from the npm registry. | Setup checks both archives in `bootstrap/`. The hidden client runner extracts them into a temporary directory when needed. |

The [Java resolver](../.pi/lib/runtime-java.ts) checks cached Java, `JAVA_HOME`, and supported launcher and system locations.
Play needs the `java` executable. Development also needs `javac`, `jar` and `javap`.
It checks the Java major version and native architecture. It also compiles and inspects a small Java class during development installation.
If `MINECRAFT_BOOTSTRAP` points to a directory with valid MDK and Gradle ZIPs, the tools can reuse them when their default cache entries are absent.

The tools check size and digest for the pinned downloads they manage directly.
Play setup supplies the checked client mappings to the NeoForge installer as a private classpath resource.
NeoForm can reuse the client mappings and binary patcher from launcher libraries or the play download cache.
GameTest preparation offers local JAR and ZIP files to Gradle through a temporary Maven directory.
Gradle checks candidates against the remote repository. When the checksum is unavailable or differs, Gradle downloads the archive.
This directory does not change the player's Maven settings. The build can still need network access.
Minecraft Launcher still supplies the game client JAR and assets.

GameTest setup runs Gradle preparation tasks to populate and check the development cache. It records preparation for the current workspace and launcher binding.
Gradle manages transitive dependencies and can fetch additional modules on a first build or test run. Use offline mode with a populated cache.
See the [Gradle runner](../.pi/lib/mod-build.ts), [GameTest preparation](../tools/game-test/runtime.ts) and [ModLens archive checks](../.pi/lib/modlens.ts).

## Local tools and checks

Use Node.js 22.19 or later for [project commands](project-commands.md). ModLens downloads from Pi Desktop use `node` on `PATH`.
The Temurin fallback and ModLens extraction use the system `tar` executable. The tool selects `System32/tar.exe` on Windows or `/usr/bin/tar` on macOS.
A hidden client run needs a graphical desktop. Runtime setup checks the archives without launching a client.

| Check | What a pass confirms |
|---|---|
| `check_game_paths` | A valid launcher root, profile or instance plan, Minecraft 1.21.1 manifest and matching client JAR. |
| `check_runtime` with `mode="play"` | Java 21 and the installed NeoForge runtime files for an actual instance. |
| `check_runtime` with development target `gametest` | JDK 21, the MDK, Wrapper, Gradle distribution and GameTest preparation for the current workspace and binding. |
| `check_runtime` with development target `client` | JDK 21, the MDK, Wrapper, Gradle distribution and the two ModLens archives. |

## Troubleshooting

| Issue | Action |
|---|---|
| Launcher root unknown or binding stale | Use the player-supplied launcher root or profile file with `set_game_dir`. Check the recorded selection again. |
| Shared instance or launcher profile conflict | Choose an independent instance and identify its launcher profile by file and key. Preserve existing profiles and instance files. |
| Damaged launcher profile file | Ask the player to restore the launcher profile file in Minecraft Launcher. |
| Missing or inconsistent vanilla files | Ask the player to install or repair Minecraft Java Edition 1.21.1 in Minecraft Launcher. Wait before repeating the path check. |
| Play installation reports an active game or launcher | Close Minecraft and Minecraft Launcher before retrying play installation. |
| `RUNTIME_MISSING` | During requested setup, install with the same mode and target as the failed runtime check. |
| `RUNTIME_INCOMPLETE` | Review the reported missing files or checks before retrying the installation. |
| Download fails | On HTTP 403 or 407, check network and proxy access. On 404, report the pinned source to a maintainer. Retry 429 or server failures after recovery. |
| The NeoForge installer fails during `DOWNLOAD_MOJMAPS` | Check Java's network and proxy access to the three Mojang metadata and mappings hosts above. |
| A pinned download fails its size or digest check | Keep the configured pins. Check the reported source and local cache file before retrying. |
| Java installation or extraction fails | Check the reported platform, system `tar` and available space. A supported local JDK 21 can also be supplied through `JAVA_HOME`. |
| The tool reports a permission or space error | Check write access and available space for the reported path before retrying. |
| GameTest preparation reports a missing dependency | Install for `mode="development"` and `target="gametest"` during requested setup. If Gradle fails, address its diagnostic before retrying. |
| Asset errors during a graphical test | Repair the assets in Minecraft Launcher for the selected root. Repeat the test after repair. |

For launches and mod behavior, follow [project commands](project-commands.md) and [behavior checks](behavior-checks.md).
