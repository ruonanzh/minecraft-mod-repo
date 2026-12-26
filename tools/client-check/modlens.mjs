import fs from "node:fs";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { setTimeout as sleep } from "node:timers/promises";
import { extractModLens, modLensMissing, prepareModLens } from "../../.pi/lib/modlens.ts";
import { wrapperFiles } from "../../.pi/lib/mod-build.ts";
import { readRuntimeTargets } from "../../.pi/lib/runtime-pins.ts";

export function transport(temp) {
  const env = { ...process.env, MODLENS_CACHE_ROOT: join(temp, "cache") };
  delete env.MCP_PORT;
  const child = spawn(process.execPath, [join(import.meta.dirname, "runtime-stdio.mjs")], {
    cwd: temp, env, windowsHide: true, stdio: ["pipe", "pipe", "ignore"],
  });
  const closed = once(child, "close").catch(() => {});
  child.stdin.on("error", () => child.kill());
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let seq = 0;
  async function request(method, params) {
    const id = ++seq;
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params, id }) + "\n");
    const timer = setTimeout(() => child.kill(), 15000);
    try {
      const line = await lines.next();
      if (line.done) throw Error("MODLENS_DISCONNECTED");
      const response = JSON.parse(line.value);
      if (response.id !== id || response.error) throw Error("MODLENS_RPC_" + method);
      return response.result;
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    closed,
    async init() {
      const hello = await request("initialize", {
        protocolVersion: "2025-06-18", capabilities: {},
        clientInfo: { name: "client-check", version: "1" },
      });
      if (!hello.capabilities.tools) throw Error("MODLENS_CAPABILITIES");
      child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
      if (!(await request("tools/list", {})).tools.some(t => t.name === "runtime"))
        throw Error("MODLENS_RUNTIME");
    },
    async call(args) {
      const result = await request("tools/call", { name: "runtime", arguments: args });
      return JSON.parse(result.content[0].text);
    },
    async close() {
      child.stdin.end();
      const timer = setTimeout(() => child.kill(), 1500);
      await closed;
      clearTimeout(timer);
    },
  };
}

export async function withModLens(paths, project, temp, offline, signal, launch) {
  if (!offline) await prepareModLens(paths.buildRoot, signal);
  const missing = modLensMissing(paths.buildRoot);
  if (missing.length) throw Error("MODLENS_MISSING " + missing.join(", "));
  await extractModLens(paths.buildRoot, temp, signal);
  fs.mkdirSync(join(project, "gradle/wrapper"), { recursive: true });
  const wrapper = "gradle/wrapper/gradle-wrapper.jar";
  fs.writeFileSync(join(project, wrapper), wrapperFiles(paths)[wrapper]);
  const input = join(temp, "input");
  fs.mkdirSync(input);
  const rpc = transport(temp);
  let sessionId;
  const stop = new AbortController();
  const abort = AbortSignal.any([signal, stop.signal]);
  const send = command => rpc.call({ action: "command", sessionId, command });
  try {
    await rpc.init();
    const setup = await rpc.call({
      action: "setup", projectDir: project, mode: "hidden",
      gradleTask: "runClient", mcVersion: readRuntimeTargets().minecraft,
    });
    if (setup.mode !== "hidden") throw Error("MODLENS_MODE");
    abort.throwIfAborted();
    let failure;
    const game = launch(abort, input)
      .catch(error => { failure ??= error; })
      .finally(() => stop.abort());
    rpc.closed.then(() => {
      if (!abort.aborted) {
        failure = Error("MODLENS_DISCONNECTED");
        stop.abort();
      }
    });
    let next = 1, lastCheck = 0;
    try {
      while (!abort.aborted) {
        if (!sessionId) {
          const sessions = await rpc.call({ action: "sessions" });
          const match = sessions.find(s => s.projectId === setup.projectId &&
            s.status === "connected" && s.state?.mode === "hidden");
          if (match) {
            sessionId = match.sessionId;
            fs.writeFileSync(join(input, "connected"), String(match.pid));
          }
        } else if (fs.existsSync(join(input, next + ".go"))) {
          const ms = Number(fs.readFileSync(join(input, next + ".go"), "utf8"));
          const status = await rpc.call({ action: "status", sessionId });
          if (status.status !== "connected" || status.state?.mode !== "hidden" ||
              !status.capabilities.window || status.capabilities.inputBackend !== "glfw")
            throw Error("MODLENS_INPUT_UNAVAILABLE");
          const result = await send({ type: "mouse_button", button: 3, down: true, holdMs: ms });
          if (result.state !== "event_delivered") throw Error("MODLENS_INPUT_FAILED");
          fs.writeFileSync(join(input, next++ + ".sent"), result.commandId);
        }
        if (sessionId && Date.now() - lastCheck > 1000) {
          lastCheck = Date.now();
          const status = await rpc.call({ action: "status", sessionId });
          if (status.status === "disconnected" || status.state?.mode !== "hidden")
            throw Error("MODLENS_DISCONNECTED");
        }
        await sleep(sessionId ? 20 : 200);
      }
    } catch (error) {
      failure = error;
    }
    if (sessionId && (failure || signal.aborted)) {
      fs.rmSync(join(input, "connected"), { force: true });
      await Promise.race([send({ type: "release_all" }).catch(() => {}), sleep(500)]);
    }
    stop.abort();
    const result = await game;
    signal.throwIfAborted();
    if (failure) throw failure;
    if (!sessionId && !result.code) throw Error("MODLENS_NO_SESSION");
    return result;
  } finally {
    await rpc.close();
  }
}
