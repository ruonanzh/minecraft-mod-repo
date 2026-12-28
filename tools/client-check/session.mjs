import fs from "node:fs";
import http from "node:http";
import { fork } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { basename, dirname, join } from "node:path";
import { safe } from "../../.pi/lib/runtime-files.ts";

// A private named pipe (Unix socket on macOS). No TCP listener or player credentials.
function endpoint(token) {
  if (!/^[0-9a-f-]{36}$/.test(token)) throw Error("INVALID_ARGUMENTS");
  return (
    (process.platform === "win32" ? "\\\\.\\pipe\\" : "/tmp/") + "mc-" + token
  );
}
function current(index) {
  try {
    if (safe(index)?.isFile()) return fs.readFileSync(index, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

export async function serve(index, key, run, idleMs = 180000) {
  const token = randomUUID(),
    controller = new AbortController();
  let timer,
    busy = false;
  const retire = () => {
    if (server.listening) server.close();
  };
  const reset = () => {
    clearTimeout(timer);
    timer = setTimeout(retire, idleMs);
  };
  const server = http.createServer(async (req, res) => {
    const send = (data) => res.end(JSON.stringify(data));
    const id = req.url.slice(1);
    if (!/^\d{8}T\d{9}Z-[a-f0-9]{8}$/.test(id))
      return send({ error: "WRONG_RUN_ID" });
    // Parallel commands may use a separate client, never overlap in this world.
    if (busy) return send({});
    if (req.headers["x-build"] !== key) {
      retire();
      return send({});
    }
    busy = true;
    clearTimeout(timer);
    res.once("close", () => {
      if (!res.writableEnded) {
        controller.abort();
        retire();
      }
    });
    try {
      send({ result: await run(id, controller.signal) });
    } catch (error) {
      send({ error: error.message });
      if (!error.message.startsWith("BEHAVIOR_COMPILE_FAILED:")) retire();
    } finally {
      busy = false;
      if (server.listening) reset();
    }
  });
  server.once("close", () => {
    clearTimeout(timer);
    if (current(index) === token) fs.rmSync(index, { force: true });
  });
  server.listen(endpoint(token));
  await once(server, "listening");
  if (process.platform !== "win32") fs.chmodSync(endpoint(token), 0o600);
  const tmp = index + "." + token;
  fs.writeFileSync(tmp, token, { flag: "wx", mode: 0o600 });
  fs.renameSync(tmp, index);
  server.token = token;
  reset();
  return server;
}

export async function submit(index, key, id, signal, token = current(index)) {
  signal?.throwIfAborted();
  if (!token) return;
  const req = http.request({
    socketPath: endpoint(token),
    method: "POST",
    path: "/" + id,
    headers: { "x-build": key },
    agent: false,
    signal,
  });
  const response = once(req, "response");
  req.end();
  try {
    const [res] = await response;
    let text = "";
    res.setEncoding("utf8");
    for await (const chunk of res) text += chunk;
    const { result, error } = JSON.parse(text);
    if (error) throw Error(error);
    return result;
  } catch (error) {
    if (!["ENOENT", "ECONNREFUSED"].includes(error.code)) throw error;
  }
}

export async function runSession(paths, folder, signal, offline) {
  const parent = dirname(dirname(folder)),
    id = basename(dirname(folder));
  const plan = JSON.parse(
    fs.readFileSync(join(folder, "scenario.json"), "utf8"),
  );
  const hash = (value) => createHash("sha256").update(value).digest("hex");
  const index = join(paths.buildRoot, "session-" + hash(parent));
  const key = hash(
    JSON.stringify([paths.build.key, plan.mod, plan.jar, plan.sha256]),
  );
  const result = await submit(index, key, id, signal);
  if (result) return result;
  const child = fork(join(import.meta.dirname, "worker.mjs"), [], {
    detached: true,
    windowsHide: true,
    stdio: ["ignore", "ignore", "ignore", "ipc"],
    execArgv: [],
  });
  let token;
  try {
    const ready = Promise.race([
      once(child, "message", { signal }),
      once(child, "exit", { signal }).then(() => {
        throw Error("CLIENT_PROCESS_FAILED");
      }),
    ]);
    child.send({ paths, index, parent, key, offline });
    [token] = await ready;
  } finally {
    if (child.connected) child.disconnect();
    child.unref();
  }
  const first = await submit(index, key, id, signal, token);
  if (!first) throw Error("CLIENT_PROCESS_FAILED");
  return first;
}
