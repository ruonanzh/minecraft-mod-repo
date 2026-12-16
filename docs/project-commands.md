# Project commands and ModDevGradle

Checked 2026-12-16 for Minecraft Java Edition 1.21.1 and NeoForge 21.1.268.

[Toolchain pins](../mod-repo.json) select JDK 21, Gradle 9.2.1 and [ModDevGradle](https://github.com/neoforged/ModDevGradle) 2.0.150.
[The project writer](../.pi/lib/mod-build.ts) uses the wrapper from [this MDK revision](https://github.com/NeoForgeMDKs/MDK-1.21.1-ModDevGradle/tree/6440947d1b46d8eab8a29258ab3be4d3bbf43caf).
The generated `build.gradle` binds the mod to `sourceSets.main` with `disableRecompilation = true`.
Its default resource input is `src/main/resources/`. Check existing build files for extra generation tasks and dependencies.
The main JAR belongs under `build/libs/`. Compare packaged entries against current inputs when diagnosing stale resources.

## Command reference

Use the workspace root and Node.js 22.19 or later. `NAME` denotes the bound mod directory name alone.
Development readiness uses `check_runtime` with `mode=development`. Validation uses `validate_mod` with `modDir=your_mods/<mod_directory_name>`.
Initialization applies only to new projects. `blank` provides an independent starting point.
The syntax is `init NAME blank [MOD_ID]`. Supply the optional ID without brackets when the directory name cannot serve as the ID.
Use 2 to 64 characters. Start with a lowercase ASCII letter. Continue with lowercase ASCII letters, digits or underscores.
Without `MOD_ID`, the initializer replaces hyphens in `NAME` with underscores and checks the same rules. Example templates keep their original IDs.
Cached builds support `--offline`. Omit it when dependencies require downloading.

```sh
node tools/mod-dev/run.ts init NAME blank
node tools/mod-dev/run.ts build NAME --offline
```

## Test the current main JAR

Use [behavior checks](behavior-checks.md) to declare the observations before launch. Review trusted Java test code under the mod directory's `.preview/`.
Run from the workspace root. Choose one command for the required environments.

| Environment | Source | Development target |
|---|---|---|
| GameTest server, the default | `ServerChecks.java` | `gametest` |
| Hidden client with local ModLens input | `Behavior.java` | `client` |
| Server followed by hidden client | Both files | Check each target separately |

```sh
node tools/mod-dev/run.ts test NAME
node tools/mod-dev/run.ts test NAME --client --check ID
node tools/mod-dev/run.ts test NAME --both --check ID --check SECOND_ID
```

Replace each client ID with a distinct assertion name. Supply one `--check` per client observation.
The server derives case names and assertion IDs from the source. It needs no client flags or graphics.
Use `--both` only for independent server and client requirements. Both use the same main JAR.

For read-only readiness checks, pass `mode="development"` and the selected `target` to `check_runtime`.
For missing dependencies, `install_runtime` accepts the same parameters. Development setup leaves launcher profiles unchanged.
The default target checks GameTest loader and Netty files. The client target checks ModLens archives.
The hidden client needs a graphical desktop. The runner manages local MCP connections.
Append `--offline` only with a populated cache. Gradle may need additional dependencies on the first run.

Inspect `.preview/test-runs/<runId>/plan.json` for the requested checks and `verdict.json` for the combined result.
For a failed launch, inspect the affected environment's `gradle.log` when present.

## Compatibility

Existing client scenarios use the original probe without ModLens. They cover only the observations they record.

```sh
node tools/mod-dev/run.ts test NAME --scenario behavior --check ID
```

## Optional example commands

Each initialization creates a separate example. Use the corresponding test only when the project still matches its assumptions.
The lamp check covers recipe loading. It cannot establish manual crafting.

```sh
node tools/mod-dev/run.ts init NAME hello-pi
node tools/mod-dev/run.ts test NAME --scenario title-clock --label "Hello Pi" --offline
```

```sh
node tools/mod-dev/run.ts init NAME pi-lamp
node tools/mod-dev/run.ts test NAME --scenario waystation-lamp --block pi_lamp:waystation_lamp --recipe pi_lamp:waystation_lamp --light 15 --offline
```

This optional check expects light level 10 in an existing variant.

```sh
node tools/mod-dev/run.ts test NAME --scenario waystation-lamp --block pi_lamp:waystation_lamp --recipe pi_lamp:waystation_lamp --light 10 --offline
```
