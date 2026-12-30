import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import type { Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const stopped = "STRUCTURE_RENDER: Browser stopped. Retry the preview. If it stops again, check WebGL support.";
type Reply = {
  targetId: string;
  sessionId: string;
  result?: { value?: string };
  exceptionDetails?: { exception?: { description?: string } };
};

// Use one private pipe and route concurrent pages' replies by CDP request ID.
function launch(browser: string, idleMs: number) {
  const dir = mkdtempSync(join(tmpdir(), "mc-structure-"));
  const child = spawn(
    browser,
    [
      "--headless",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
      "--enable-unsafe-swiftshader",
      "--user-data-dir=" + dir,
      "--remote-debugging-pipe",
      "about:blank",
    ],
    {
      stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
      windowsHide: true,
    },
  );
  const input = child.stdio[3] as Socket;
  const output = child.stdio[4] as Socket;
  const requests = new Map<
    number,
    {
      resolve: (value: Reply) => void;
      reject: (error: Error) => void;
    }
  >();
  let seq = 0,
    active = 0,
    buffer = "";
  let closing = false;
  let idle: NodeJS.Timeout | undefined;
  const ended = new Promise<void>((resolve) =>
    child.once("close", () => resolve()),
  );
  const cleanup = ended.then(() =>
    rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }),
  );

  function close() {
    if (!closing) {
      closing = true;
      clearTimeout(idle);
      process.off("beforeExit", stop);
      for (const request of requests.values()) request.reject(Error(stopped));
      if (input.writable)
        input.write(
          JSON.stringify({ id: ++seq, method: "Browser.close" }) + "\0",
        );
      if (child.exitCode === null && child.signalCode === null) {
        const force = setTimeout(() => child.kill(), 2000);
        void ended.then(() => clearTimeout(force));
      }
    }
    return cleanup;
  }
  function stop() {
    void close().catch(() => {});
  }
  child.once("error", stop);
  child.once("close", stop);
  input.on("error", stop);
  output.on("error", stop);
  output.on("end", stop);
  output.setEncoding("utf8");
  output.on("data", (chunk: string) => {
    buffer += chunk;
    while (true) {
      const i = buffer.indexOf("\0");
      if (i < 0) break;
      let reply;
      try {
        reply = JSON.parse(buffer.slice(0, i));
      } catch {
        // A failed pipe must reject pending renders, not crash the host.
        return stop();
      }
      buffer = buffer.slice(i + 1);
      const request = requests.get(reply?.id);
      if (!request) continue;
      if (reply.error)
        request.reject(Error("STRUCTURE_RENDER: " + reply.error.message));
      else request.resolve(reply.result);
    }
  });

  async function send(
    method: string,
    params: object,
    sessionId?: string,
    signal?: AbortSignal,
  ) {
    if (closing) throw Error(stopped);
    signal?.throwIfAborted();
    const id = ++seq;
    const abort = () => requests.get(id)?.reject(signal?.reason);
    try {
      return await new Promise<Reply>((resolve, reject) => {
        requests.set(id, { resolve, reject });
        signal?.addEventListener("abort", abort, { once: true });
        input.write(JSON.stringify({ method, params, id, sessionId }) + "\0");
      });
    } finally {
      signal?.removeEventListener("abort", abort);
      requests.delete(id);
    }
  }

  async function evaluate(expression: string, signal?: AbortSignal) {
    clearTimeout(idle);
    process.off("beforeExit", stop);
    child.ref();
    input.ref();
    output.ref();
    active++;
    let targetId: string | undefined;
    const timeout = setTimeout(stop, 60000);
    try {
      ({ targetId } = await send("Target.createTarget", {
        url: "about:blank",
      }));
      signal?.throwIfAborted();
      const { sessionId } = await send("Target.attachToTarget", {
        targetId,
        flatten: true,
      });
      const response = await send(
        "Runtime.evaluate",
        { expression, awaitPromise: true, returnByValue: true },
        sessionId,
        signal,
      );
      const data = response.result?.value;
      if (!data)
        throw Error(
          "STRUCTURE_RENDER: " +
            (response.exceptionDetails?.exception?.description?.split(
              "\n",
            )[0] || "No image. Check browser WebGL support."),
        );
      return data;
    } finally {
      if (targetId && !closing)
        await send("Target.closeTarget", { targetId }).catch(stop);
      clearTimeout(timeout);
      active--;
      if (!active && !closing) {
        // A one-shot CLI can exit without waiting for the idle deadline.
        idle = setTimeout(stop, idleMs).unref();
        process.once("beforeExit", stop);
        child.unref();
        input.unref();
        output.unref();
      }
    }
  }
  return {
    evaluate,
    close,
    get closing() {
      return closing;
    },
  };
}

export function createPreviewBrowser(idleMs = 45000) {
  let current: ReturnType<typeof launch> | undefined;
  return {
    async evaluate(browser: string, expression: string, signal?: AbortSignal) {
      signal?.throwIfAborted();
      if (!current || current.closing) current = launch(browser, idleMs);
      return current.evaluate(expression, signal);
    },
    async close() {
      await current?.close();
    },
  };
}
