import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { modDirectory } from "../../.pi/lib/mod-build.ts";
import { developmentPaths } from "../../.pi/lib/runtime.ts";
import {
  digest,
  evaluate,
  requirePreviousChecks,
  safePath,
  scenario,
} from "../../.pi/lib/client-check-evidence.ts";
import { runProbe } from "../client-check/run.mjs";
import { measurePixels } from "../client-check/world-check/verify.mjs";

export async function runTest(
  cwd: string,
  name: string,
  args: string[],
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const offline = args.includes("--offline");
  const params = args.filter((a) => a !== "--offline");
  const plan = scenario(params);
  const root = modDirectory(cwd, name);
  const { validateMod, inspectArtifact } =
    await import("../../.pi/lib/mod-artifacts.ts");
  const artifact = inspectArtifact(root);
  requirePreviousChecks(root, artifact.jarSha256, plan);
  const paths = await developmentPaths(cwd, signal);
  const runId =
    new Date().toISOString().replace(/[-:.]/g, "") +
    "-" +
    randomUUID().slice(0, 8);
  const parent = safePath(root, ".preview", "client-check");
  fs.mkdirSync(parent, { recursive: true });
  const folder = path.join(fs.realpathSync(parent), runId);
  fs.mkdirSync(folder);
  const write = (file: string, data: string) =>
    fs.writeFileSync(path.join(folder, file), data, { flag: "wx" });
  const save = (file: string, data: unknown) =>
    write(file + ".json", JSON.stringify(data, null, 2) + "\n");
  const source =
    plan.id === "behavior"
      ? fs.readFileSync(safePath(root, ".preview", "Behavior.java"))
      : undefined;
  const input = {
    ...plan,
    ...(source ? artifact.binding : {}),
    behaviorSha256: source && digest(source),
    args: params,
    runId,
    control: "normal",
    mod: artifact.modId,
    version: artifact.version,
    minecraft: "1.21.1",
    neoforge: "21.1.268",
    jar: path.basename(artifact.jar),
    sha256: artifact.jarSha256,
  };
  const context = {
    runId,
    scenario: plan.id,
    ...(source
      ? { scenarioSha256: digest(Buffer.from(JSON.stringify(input))) }
      : {}),
    control: input.control,
    sha256: input.sha256,
    exit: -1,
    ms: 0,
    pixels: undefined as number[][] | undefined,
  };
  const start = Date.now();
  console.log("Client check: " + folder);
  try {
    for (const part of ["mods", "config", "saves"])
      fs.mkdirSync(path.join(folder, part));
    const copy = safePath(folder, "mods", input.jar);
    fs.copyFileSync(artifact.jar, copy, fs.constants.COPYFILE_EXCL);
    assert.equal(digest(fs.readFileSync(copy)), input.sha256, "JAR_CHANGED");
    save("scenario", input);
    if (source)
      fs.writeFileSync(path.join(folder, "Behavior.java"), source, {
        flag: "wx",
      });
    write("config/fml.toml", "versionCheck = false\n");
    write(
      "options.txt",
      [
        "version:3955",
        "lang:en_us",
        "guiScale:2",
        "pauseOnLostFocus:false",
        "narrator:0",
        "onboardAccessibility:false",
        "soundCategory_master:0.0",
        "maxFps:60",
        "fullscreen:false",
        ...(plan.id !== "title-clock"
          ? [
              "fov:-0.225",
              "gamma:0.6",
              "renderDistance:5",
              "simulationDistance:5",
              "enableVsync:false",
              "tutorialStep:none",
              "bobView:false",
              "autoJump:false",
              "entityShadows:true",
            ]
          : []),
        "",
      ].join("\n"),
    );
    const { code, stdout, stderr } = await runProbe(
      paths,
      plan.id,
      folder,
      signal,
      false,
      offline,
    );
    context.exit = code;
    context.ms = Date.now() - start;
    write(
      "gradle.log",
      (stdout + "\n" + stderr)
        .split(/\r?\n/)
        .filter(
          (s) =>
            !/token|uuid|user ?name|xuid|user properties|session id|clientid|args \[|access key/i.test(
              s,
            ),
        )
        .join("\n"),
    );
    assert.equal(code, 0, "CLIENT_PROCESS_FAILED");
    if (
      plan.id === "waystation-lamp" &&
      JSON.parse(fs.readFileSync(safePath(folder, "report.json"), "utf8"))
        .status === "PASS"
    ) {
      for (const file of fs.readdirSync(safePath(folder, "evidence")))
        safePath(folder, "evidence", file);
      context.pixels = await measurePixels(folder, paths.java, signal);
    }
    save("process", context);
    assert.equal(
      (await validateMod(cwd, root)).jarSha256,
      input.sha256,
      "JAR_CHANGED",
    );
    signal?.throwIfAborted();
    const verdict = evaluate(folder, input.sha256);
    if (verdict.status !== "PASS")
      throw Error(verdict.reason || "PROBE_FAILED");
    save("verdict", verdict);
    console.log("PASS: " + JSON.stringify(verdict));
  } catch (error) {
    const reason =
      error instanceof Error ? error.message.slice(0, 350) : "CHECK_FAILED";
    if (!fs.existsSync(path.join(folder, "process.json")))
      save("process", context);
    if (!fs.existsSync(path.join(folder, "gradle.log")))
      write("gradle.log", reason);
    save("verdict", { ...context, status: "FAIL", reason });
    throw error;
  }
}
