import fs from "node:fs";
import { join, dirname } from "node:path";
import { runGradle } from "../../.pi/lib/mod-build.ts";

// Compile only the independent probe. A fresh project prevents stale classes
// and concurrent runs sharing the runClient working directory.
export async function runProbe(
  paths,
  id,
  folder,
  signal,
  compileOnly = false,
  offline = false,
  hidden = false,
) {
  const kind =
    id === "waystation-lamp" || id === "behavior"
      ? "world-check"
      : "acceptance";
  const source = join(import.meta.dirname, kind);
  const project = fs.mkdtempSync(join(paths.buildRoot, "check-"));
  const temp = fs.mkdtempSync(join(dirname(paths.buildRoot), "t-"));
  try {
    for (const file of [
      "src",
      "build.gradle",
      "settings.gradle",
      "gradle.properties",
    ])
      fs.cpSync(join(source, file), join(project, file), { recursive: true });
    if (id === "behavior")
      fs.copyFileSync(
        join(folder, "Behavior.java"),
        join(project, "src/main/java/dev/gameragent/checks/Behavior.java"),
        fs.constants.COPYFILE_EXCL,
      );
    const env = {
      PI_CHECK_GAME: folder,
      PI_CHECK_BUILD: join(project, "build"),
      TEMP: temp,
      TMP: temp,
      TMPDIR: temp,
    };
    const limit = AbortSignal.timeout(900000);
    const abort = signal ? AbortSignal.any([signal, limit]) : limit;
    const launch = (control, input) => runGradle(
      paths,
      project,
      [
        ...(offline ? ["--offline"] : []),
        ...(input ? ["--init-script", ".modlens/runtime/init.gradle"] : []),
        compileOnly ? "classes" : "runClient",
      ],
      control,
      { ...env, PI_CHECK_INPUT: input ?? "" },
    );
    if (!hidden || compileOnly) return await launch(abort);
    const { withModLens } = await import("./modlens.mjs");
    return await withModLens(paths, project, temp, offline, abort, launch);
  } finally {
    for (const dir of [project, temp])
      fs.rmSync(dir, {
        force: true,
        recursive: true,
        maxRetries: 5,
        retryDelay: 250,
      });
  }
}
