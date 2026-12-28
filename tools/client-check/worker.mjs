import fs from "node:fs";
import { join, dirname } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { setTimeout as sleep } from "node:timers/promises";
import { firstDiagnostic } from "../../.pi/lib/mod-build.ts";
import { safePath } from "../../.pi/lib/client-check-evidence.ts";
import { direct } from "./direct.mjs";
import { withModLens } from "./modlens.mjs";
import { serve } from "./session.mjs";

const [{ paths, index, parent, key, offline }] = await once(process, "message");
const temp = fs.mkdtempSync(join(dirname(paths.buildRoot), "t-"));
const project = join(temp, "check");
const stop = new AbortController();
let game,
  clientRun,
  compiler,
  lines,
  client,
  ended,
  server,
  header = "";
const logFile = () => join(game, "logs/latest.log");

function initialize(folder, id) {
  clientRun = id;
  game = safePath(parent, id, "game");
  fs.mkdirSync(game);
  for (const name of ["mods", "config", "options.txt"])
    fs.cpSync(join(folder, name), join(game, name), { recursive: true });
  fs.mkdirSync(join(game, "saves"));
  fs.mkdirSync(project);
  for (const file of ["build.gradle", "settings.gradle", "gradle.properties"])
    fs.copyFileSync(
      join(import.meta.dirname, "world-check", file),
      join(project, file),
    );
  const list = join(temp, "classpath.txt");
  fs.writeFileSync(
    list,
    [join(game, "mods/pi-check-helper.jar"), ...paths.build.classpath].join(
      "\n",
    ),
  );
  compiler = spawn(
    paths.java,
    [
      "-Xmx512m",
      "-Duser.language=en",
      "-Dfile.encoding=UTF-8",
      join(import.meta.dirname, "BehaviorCompiler.java"),
      parent,
      list,
    ],
    { cwd: temp, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
  );
  compiler.stderr.on("data", (data) => {
    compiler.diagnostic = ((compiler.diagnostic || "") + data).slice(-4096);
  });
  compiler.stdin.on("error", () => compiler.kill());
  compiler.on("error", (error) => {
    compiler.diagnostic = error.message;
  });
  lines = createInterface({ input: compiler.stdout })[Symbol.asyncIterator]();
}

async function compile(folder, id, signal) {
  safePath(folder, "Behavior.java");
  const start = performance.now();
  compiler.stdin.write(id + "\n");
  const { value } = await lines.next();
  signal.throwIfAborted();
  if (value !== "OK") {
    if (value !== "ERROR")
      throw Error(compiler.diagnostic || "CLIENT_PROCESS_FAILED");
    const diagnostic = firstDiagnostic(
      fs.readFileSync(safePath(folder, "diagnostics.txt"), "utf8"),
    ).replaceAll(join(folder, "Behavior.java"), "Behavior.java");
    throw Error(
      "BEHAVIOR_COMPILE_FAILED: Check .preview/Behavior.java.\n" + diagnostic,
    );
  }
  return Math.round(performance.now() - start);
}

async function run(id, cancel) {
  const folder = safePath(parent, id, "client");
  const plan = JSON.parse(
    fs.readFileSync(safePath(folder, "scenario.json"), "utf8"),
  );
  if (plan.runId !== id || plan.id !== "behavior") throw Error("WRONG_RUN_ID");
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(300000)]);
  const abort = () => {
    compiler?.kill();
    stop.abort();
  };
  signal.addEventListener("abort", abort, { once: true });
  try {
    if (!game) initialize(folder, id);
    const compileMs = await compile(folder, id, signal);
    const clientReused = !!client;
    const offset = clientReused ? fs.statSync(logFile()).size : 0;
    fs.writeFileSync(join(game, "next.tmp"), id, { flag: "wx" });
    fs.renameSync(join(game, "next.tmp"), join(game, "next"));
    if (!client) {
      client = withModLens(
        paths,
        project,
        temp,
        offline,
        stop.signal,
        (abort, input, setup) =>
          direct({
            paths,
            folder: game,
            temp,
            project,
            abort,
            input,
            setup,
            persistent: true,
          }),
      )
        .then(
          (result) => {
            ended = result;
          },
          (error) => {
            ended = { error };
          },
        )
        .finally(() => server.close());
    }
    const file = join(folder, "report.json");
    while (!fs.existsSync(file)) {
      if (ended)
        throw (
          ended.error ||
          Error(
            "CLIENT_PROCESS_FAILED: " +
              firstDiagnostic(ended.stderr + "\n" + ended.stdout),
          )
        );
      await sleep(25, undefined, { signal });
    }
    const report = JSON.parse(fs.readFileSync(file, "utf8"));
    if (report.runId !== id || report.world !== "Check-" + id.slice(-8))
      throw Error("STALE_REPORT");
    if (report.retired) server.close();
    const save = join("saves", report.world);
    if (fs.existsSync(join(game, save)))
      fs.renameSync(join(game, save), join(folder, save));
    const log = fs.readFileSync(logFile()).subarray(offset).toString();
    // Keep startup resource warnings, but never reuse another world's observations.
    if (!clientReused) {
      const startup = [];
      for (const line of log.split(/\r?\n/)) {
        if (line.includes("[Behavior check] " + id + " joining")) break;
        if (!line.includes("[Behavior check]")) startup.push(line);
      }
      header = startup.join("\n");
    }
    const snapshot = clientReused ? header + "\n" + log : log;
    fs.mkdirSync(join(folder, "logs"));
    fs.writeFileSync(join(folder, "logs/latest.log"), snapshot, { flag: "wx" });
    return { code: 0, clientRun, clientReused, compileMs };
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

try {
  server = await serve(index, key, run);
  const closed = once(server, "close");
  process.send(server.token);
  await closed;
} finally {
  compiler?.stdin.end();
  if (client && !ended) {
    fs.writeFileSync(join(game, "stop"), "");
    const timer = setTimeout(() => stop.abort(), 5000);
    await client;
    clearTimeout(timer);
  }
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 4 });
}
