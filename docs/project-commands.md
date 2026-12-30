# Project commands and ModDevGradle

Checked 2026-12-26 for Minecraft Java Edition 1.21.1 and NeoForge 21.1.268.

[Toolchain pins](../mod-repo.json) select JDK 21, Gradle 9.2.1 and [ModDevGradle](https://github.com/neoforged/ModDevGradle) 2.0.150.
[The project writer](../.pi/lib/mod-build.ts) uses the wrapper from [this MDK revision](https://github.com/NeoForgeMDKs/MDK-1.21.1-ModDevGradle/tree/6440947d1b46d8eab8a29258ab3be4d3bbf43caf).
The generated `build.gradle` binds the mod to `sourceSets.main` with `disableRecompilation = true`.
Its default resource input is `src/main/resources/`. Check existing build files for extra generation tasks and dependencies.
The main JAR belongs under `build/libs/`. Compare packaged entries against current inputs when diagnosing stale resources.

## Command reference

Use the workspace root and Node.js 22.19 or later. `NAME` denotes the bound mod directory name alone.
Workspace readiness uses `check_runtime` without arguments. Requested setup uses `install_runtime` without arguments to prepare the instance, builds and tests. Validation uses `validate_mod` with `modDir=your_mods/<mod_directory_name>`.
Initialization applies only to new projects. `blank` provides an independent starting point.
The syntax is `init NAME blank [MOD_ID]`. Supply the optional ID without brackets when the directory name cannot serve as the ID.
Use 2 to 64 characters. Start with a lowercase ASCII letter. Continue with lowercase ASCII letters, digits or underscores.
Without `MOD_ID`, the initializer replaces hyphens in `NAME` with underscores and checks the same rules. Example templates keep their original IDs.
Cached builds support `--offline`. Omit it when dependencies require downloading.

```sh
node tools/mod-dev/run.ts init NAME blank
node tools/mod-dev/run.ts build NAME --offline
```

## Optional client test of the current main JAR

Write the observations in `.preview/Behavior.java` using the [behavior checks](behavior-checks.md) interface.
Review the Java source before running it. Supply a distinct `--check` ID for each observation.

```sh
node tools/mod-dev/run.ts test NAME --check ID
node tools/mod-dev/run.ts test NAME --check ID --check SECOND_ID --offline
```

For world generation checks, choose `--world normal` to enable natural structures.
Add `--no-structures` for a comparison with the same seed and structure generation disabled.
The defaults are `--world flat` without structures and `--seed 314159`. A seed is a signed 64-bit decimal integer.

```sh
node tools/mod-dev/run.ts test NAME --check ID --world normal --seed 123
node tools/mod-dev/run.ts test NAME --check ID --world normal --seed 123 --no-structures
```

Setup compiles the helper separately. Each test compiles the current `Behavior.java` and loads it with a new class loader.
The isolated NeoForge client and ModLens connection can stay open for three minutes between tests of the same project.
Each test opens a new world. A changed main JAR or build environment starts a new client.
A graphical desktop is required. The game process uses a test identity and a separate save.
Use `--offline` with populated caches. The first build may need additional dependencies.

Under `.preview/test-runs/<runId>/`, see `plan.json` for the request, `client/client.log` for launch diagnostics,
`client/report.json` for observations and `verdict.json` for the final result.
Only the main mod JAR is eligible for installation.

## Compatibility

The older `--client` option and explicit scenarios use the same isolated launcher.
Move observations from `ServerChecks.java` into `Behavior.java` and retain existing client observations.
Use the original assertion IDs. When names collide, use the reported `server.case.id` names.
For old cases without assertion IDs, preserve their case names. Keep the original files for reference.
The old `--both` flag is unsupported. A validated build can be installed without a client run.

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
