import fs from "node:fs";
import { delimiter, join, relative } from "node:path";
import { assertGameBinding, readState } from "../../.pi/lib/game-paths.ts";
import { developmentPaths } from "../../.pi/lib/runtime-java.ts";
import { play } from "../../.pi/lib/runtime-play.ts";
import { checkedBuild } from "../../.pi/lib/build-runtime.ts";
import { runProcess } from "../../.pi/lib/proc.ts";
import { direct } from "./direct.mjs";
import { withModLens } from "./modlens.mjs";

async function compile(paths, temp, folder, classpath, signal) {
  const src = join(import.meta.dirname, "import");
  const output = join(temp, "classes");
  fs.mkdirSync(join(output, "META-INF"), { recursive: true });
  fs.copyFileSync(
    join(src, "neoforge.mods.toml"),
    join(output, "META-INF/neoforge.mods.toml"),
  );
  // An argument file keeps the prepared NeoForge classpath off the Windows
  // command line. Do not execute annotation processors from the game.
  const args = [
    "-proc:none",
    "-encoding",
    "UTF-8",
    "-cp",
    classpath.join(delimiter),
    "-d",
    output,
    join(src, "StructureImport.java"),
  ];
  fs.writeFileSync(
    join(temp, "javac.args"),
    args.map((arg) => JSON.stringify(arg)).join("\n"),
  );
  for (const [file, options] of [
    [paths.javac, ["@javac.args"]],
    [
      paths.jar,
      [
        "--create",
        "--file",
        join(folder, "mods", "import.jar"),
        "-C",
        output,
        ".",
      ],
    ],
  ]) {
    const result = await runProcess(file, options, { cwd: temp, signal });
    if (result.code)
      throw Error(
        "IMPORT_COMPILE: " + (result.stderr || result.stdout).slice(0, 600),
      );
  }
}

async function launchImport({ cwd, folder, signal }) {
  const paths = await developmentPaths(cwd, signal);
  const gaps = await play(cwd, false, signal);
  if (gaps.length) throw Error("PLAY_MISSING: " + gaps.join(", "));
  const { classpath } = await checkedBuild(cwd, paths, signal);
  const temp = join(folder, "import-temp");
  const project = join(temp, "helper");
  fs.mkdirSync(temp);
  fs.mkdirSync(project);
  for (const file of ["build.gradle", "settings.gradle", "gradle.properties"])
    fs.copyFileSync(
      join(import.meta.dirname, "world-check", file),
      join(project, file),
    );
  await compile(paths, temp, folder, classpath, signal);
  assertGameBinding(cwd, paths.binding);
  return withModLens(
    paths,
    project,
    temp,
    true,
    signal,
    (abort, input, setup) =>
      direct({ paths, folder, temp, project, abort, input, setup }),
  );
}

// The caller creates a private staging directory, publishes only saves/Copy
// after readback, and owns cleanup even when the client fails to start.
export async function runImport(job, launch = launchImport) {
  const { cwd, folder, at, rotation, dimension, name } = job;
  const deadline = AbortSignal.timeout(300000);
  const signal = job.signal
    ? AbortSignal.any([job.signal, deadline])
    : deadline;
  signal.throwIfAborted();
  const state = readState(cwd);
  const { gameDir, launcherRoot } = state.binding ?? state;
  const report = join(folder, "import-result.json");
  const root = fs.realpathSync(folder);
  const real = (file) => fs.realpathSync(join(folder, file));
  if (
    [gameDir, launcherRoot].some((path) => path && !relative(root, path)) ||
    fs.existsSync(report) ||
    fs.existsSync(join(folder, "import-plan.json")) ||
    ["saves/Copy/level.dat", "structure.nbt"].some(
      (file) =>
        !fs.existsSync(join(folder, file)) || real(file) !== join(root, file),
    )
  )
    throw Error("IMPORT_DIRECTORY");
  fs.mkdirSync(join(folder, "mods"));
  fs.writeFileSync(
    join(folder, "import-plan.json"),
    JSON.stringify({ name, dimension, rotation, at }),
    { flag: "wx" },
  );
  fs.writeFileSync(
    join(folder, "options.txt"),
    [
      "onboardAccessibility:false",
      "tutorialStep:none",
      "renderDistance:6",
      "simulationDistance:5",
      "enableVsync:false",
      "maxFps:60",
      "pauseOnLostFocus:false",
      "soundCategory_master:0.0",
      "narrator:0",
    ].join("\n"),
    { flag: "wx" },
  );
  const result = await launch({ cwd, folder, signal });
  signal.throwIfAborted();
  const status = fs.existsSync(report)
    ? JSON.parse(fs.readFileSync(report, "utf8"))
    : {};
  if (
    result.code !== 0 ||
    status.failure ||
    status.saved !== true ||
    status.stopped !== true ||
    status.joins !== 0
  )
    throw Error(
      "IMPORT_FAILED: " + (status.failure || "No clean save before login."),
    );
  return status;
}
