import { stat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { Query } from "./inspect.ts";
import { runProcess } from "./proc.ts";

const cache = new Map<string, string>();
const pending = new Map<
  string,
  { signal?: AbortSignal; result: Promise<string> }
>();
let cachedChars = 0;

export async function javap(
  bin: string,
  file: string,
  type: string,
  query: Query,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const { dev, ino, size, mtimeNs, ctimeNs } = await stat(file, {
    bigint: true,
  });
  signal?.throwIfAborted();
  // Keep descriptors with bytecode so overload filters can reuse a class.
  const flags = query.action === "bytecode" ? ["-c", "-s"] : [];
  const key = [
    bin,
    resolve(file),
    dev,
    ino,
    size,
    mtimeNs,
    ctimeNs,
    type,
    ...flags,
  ].join("\0");
  const hit = cache.get(key);
  if (hit !== undefined) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  // One caller's cancellation must not stop an unrelated request.
  const active = pending.get(key);
  if (active && active.signal === signal) return active.result;
  const result = readClass(bin, file, type, flags, signal);
  pending.set(key, { result, signal });
  try {
    const output = await result;
    if (!cache.has(key)) {
      cache.set(key, output);
      cachedChars += output.length;
      while (cache.size > 64 || cachedChars > 8 * 1024 * 1024) {
        const [oldest, text] = cache.entries().next().value!;
        cache.delete(oldest);
        cachedChars -= text.length;
      }
    }
    return output;
  } finally {
    if (pending.get(key)?.result === result) pending.delete(key);
  }
}

async function readClass(
  bin: string,
  file: string,
  type: string,
  flags: string[],
  signal?: AbortSignal,
) {
  const proc = await runProcess(
    bin,
    ["-p", ...flags, "-classpath", file, type],
    {
      cwd: dirname(file),
      signal,
      timeoutMs: 15000,
      stdoutLimit: 16 * 1024 * 1024,
    },
  );
  if (proc.code !== 0) throw Error("JAVAP_FAILED: " + proc.stderr.slice(-1000));
  return proc.stdout;
}
