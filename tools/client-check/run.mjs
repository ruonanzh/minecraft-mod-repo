import fs from "node:fs";
import { join, dirname } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import {
  inputSha256,
  readBuildIdentity,
  runGradle,
  firstDiagnostic,
} from "../../.pi/lib/mod-build.ts";
import { preparedHelper } from "../../.pi/lib/build-runtime.ts";
import { safe, digest } from "../../.pi/lib/runtime-files.ts";
import { direct } from "./direct.mjs";
import { withModLens } from "./modlens.mjs";

export async function compileProbe(
  paths,
  project,
  signal,
  offline,
  compile = runGradle,
) {
  signal?.throwIfAborted();
  const key = createHash("sha256")
    .update(
      JSON.stringify([
        inputSha256(project),
        readBuildIdentity().toolchainSha256,
        paths.javaHome,
        paths.build.key,
      ]),
    )
    .digest("hex");
  const index = join(paths.buildRoot, "helper-" + key + ".txt");
  if (safe(index)?.isFile()) {
    const sha = fs.readFileSync(index, "utf8");
    if (/^[a-f0-9]{64}$/.test(sha)) {
      const file = preparedHelper(paths, sha);
      if (
        safe(file)?.isFile() &&
        (await digest(file, "sha256", signal)) === sha
      )
        return { file, sha, reused: true };
    }
  }
  const result = await compile(
    paths,
    project,
    [...(offline ? ["--offline"] : []), "jar"],
    signal,
    { PI_CHECK_BUILD: join(project, "build") },
  );
  if (result.code !== 0)
    throw Error(
      "HELPER_BUILD_FAILED: " +
        firstDiagnostic(result.stderr + "\n" + result.stdout),
    );
  const jar = join(project, "build/libs/probe.jar");
  const sha = await digest(jar, "sha256", signal);
  const file = preparedHelper(paths, sha);
  const tmp = join(project, randomUUID());
  safe(file);
  fs.copyFileSync(jar, tmp, fs.constants.COPYFILE_EXCL);
  fs.renameSync(tmp, file);
  fs.writeFileSync(tmp, sha, { flag: "wx" });
  fs.renameSync(tmp, index);
  return { file, sha, reused: false };
}

// Reuse compilation only. Each run has its own client, input channel and world.
export async function runProbe(paths, id, folder, signal, offline = false) {
  const kind = id === "title-clock" ? "acceptance" : "world-check";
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
    const limit = AbortSignal.timeout(900000);
    const abort = signal ? AbortSignal.any([signal, limit]) : limit;
    const start = Date.now();
    const helper =
      id === "waystation-lamp"
        ? {
            file: preparedHelper(paths, paths.build.helper),
            sha: paths.build.helper,
            reused: true,
          }
        : await compileProbe(paths, project, abort, offline);
    const compileMs = Date.now() - start;
    const dest = join(folder, "mods", "pi-check-helper.jar");
    fs.copyFileSync(helper.file, dest, fs.constants.COPYFILE_EXCL);
    if ((await digest(dest, "sha256", abort)) !== helper.sha)
      throw Error("HELPER_CHANGED");
    const result = await withModLens(
      paths,
      project,
      temp,
      offline,
      abort,
      (control, input, setup) =>
        direct({ paths, folder, temp, project, abort: control, input, setup }),
    );
    return {
      ...result,
      helperSha256: helper.sha,
      reused: helper.reused,
      compileMs,
    };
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
