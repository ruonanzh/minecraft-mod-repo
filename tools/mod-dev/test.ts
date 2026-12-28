import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { modDirectory } from "../../.pi/lib/mod-build.ts";
import { checkedBuild } from "../../.pi/lib/build-runtime.ts";
import { developmentPaths } from "../../.pi/lib/runtime.ts";
import { readRuntimeTargets } from "../../.pi/lib/runtime-pins.ts";
import {
  digest,
  evaluate,
  safePath,
  scenario,
} from "../../.pi/lib/client-check-evidence.ts";
import {
  testPlan,
  requireHistory,
  summarize,
} from "../../.pi/lib/test-evidence.ts";
import { measurePixels } from "../client-check/world-check/verify.mjs";

export async function runTest(
  cwd: string,
  name: string,
  args: string[],
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const offline = args.includes("--offline");
  const root = modDirectory(cwd, name);
  const { validateMod, inspectArtifact } =
    await import("../../.pi/lib/mod-artifacts.ts");
  const artifact = inspectArtifact(root);
  const runId =
    new Date().toISOString().replace(/[-:.]/g, "") +
    "-" +
    randomUUID().slice(0, 8);
  const request = await testPlan(root, runId, args);
  requireHistory(root, request);
  signal?.throwIfAborted();
  const parent = safePath(root, ".preview", "test-runs");
  fs.mkdirSync(parent, { recursive: true });
  const dir = path.join(fs.realpathSync(parent), runId);
  fs.mkdirSync(dir);
  const record = (file: string, data: unknown) =>
    fs.writeFileSync(
      safePath(dir, file + ".json"),
      JSON.stringify(data, null, 2) + "\n",
      { flag: "wx" },
    );
  record("plan", request);
  console.log("Test run: " + dir);
  try {
    const paths = await developmentPaths(cwd, signal);
    signal?.throwIfAborted();
    const { play } = await import("../../.pi/lib/runtime-play.ts");
    const { assertGameBinding } = await import("../../.pi/lib/game-paths.ts");
    const missing = await play(cwd, false, signal);
    assert(!missing.length, "PLAY_MISSING: " + missing.join(", "));
    assertGameBinding(cwd, paths.binding);
    await runClient(request.client.args, paths);
    assertGameBinding(cwd, paths.binding);
    const verdict = await summarize(root, request);
    signal?.throwIfAborted();
    record("verdict", verdict);
    console.log("PASS: " + JSON.stringify(verdict));
  } catch (error) {
    record("verdict", {
      runId,
      sha256: request.sha256,
      status: "FAIL",
      reason:
        error instanceof Error ? error.message.slice(0, 350) : "CHECK_FAILED",
    });
    throw error;
  }

  async function runClient(
    params: string[],
    paths: Awaited<ReturnType<typeof developmentPaths>>,
  ) {
    const { runProbe } = await import("../client-check/run.mjs");
    const plan = scenario(params);
    const folder = safePath(dir, "client");
    fs.mkdirSync(folder);
    const write = (file: string, data: string) =>
      fs.writeFileSync(path.join(folder, file), data, { flag: "wx" });
    const save = (file: string, data: unknown) =>
      write(file + ".json", JSON.stringify(data, null, 2) + "\n");
    const source =
      plan.id === "behavior"
        ? fs.readFileSync(safePath(root, ".preview", "Behavior.java"))
        : undefined;
    const { minecraft, neoforge } = readRuntimeTargets();
    const input = {
      ...plan,
      hidden: true,
      ...(source ? artifact.binding : {}),
      behaviorSha256: source && digest(source),
      args: params,
      runId,
      control: "normal",
      mod: artifact.modId,
      version: artifact.version,
      minecraft,
      neoforge,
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
      helperSha256: "",
      reused: false,
      compileMs: 0,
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
      const build = await checkedBuild(cwd, paths, signal);
      const {
        code,
        stdout,
        stderr,
        helperSha256,
        reused,
        compileMs,
        clientRun,
        clientReused,
      } = await runProbe({ ...paths, build }, plan.id, folder, signal, offline);
      Object.assign(context, {
        helperSha256,
        reused,
        compileMs,
        clientRun,
        clientReused,
      });
      context.exit = code;
      context.ms = Date.now() - start;
      write(
        "client.log",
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
    } catch (error) {
      const reason =
        error instanceof Error ? error.message.slice(0, 350) : "CHECK_FAILED";
      if (!fs.existsSync(path.join(folder, "process.json")))
        save("process", context);
      if (!fs.existsSync(path.join(folder, "client.log")))
        write("client.log", reason);
      save("verdict", { ...context, status: "FAIL", reason });
      throw error;
    }
  }
}
