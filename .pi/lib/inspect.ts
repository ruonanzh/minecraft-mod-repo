import { Worker } from "node:worker_threads";
import { join, dirname } from "node:path";
import { runProcess } from "./proc.ts";
type Paths = {
  minecraftVersion: string;
  loaderVersion: string;
  launcherRoot: string;
  gradleHome?: string;
  neoFormHome?: string;
  buildRoot?: string;
  javap?: string;
};
type Query = {
  action: string;
  query: string;
  offset?: number;
  limit?: number;
  locale?: string;
};
interface Result {
  page: string[];
  next: number | null;
  total: number;
  source: string[];
  missing: string[];
  classFile?: string;
}
export function paginate(rows: string[], q: Query) {
  const start = q.offset ?? 0;
  const page: string[] = [];
  let bytes = 0;
  for (const row of rows.slice(start, start + (q.limit ?? 40))) {
    const line = row.length > 2000 ? row.slice(0, 2000) + "..." : row;
    bytes += Buffer.byteLength(line) + 1;
    if (bytes > 24000) break;
    page.push(line);
  }
  return {
    page,
    total: rows.length,
    next: start + page.length < rows.length ? start + page.length : null,
  };
}
export async function inspectGame(
  paths: Paths,
  q: Query,
  signal?: AbortSignal,
  cwd = process.cwd(),
) {
  signal?.throwIfAborted();
  const { query, action, offset = 0, limit = 40, locale = "en_us" } = q;
  if (
    !["search", "read", "translate", "members"].includes(action) ||
    typeof query !== "string" ||
    !query.trim() ||
    query.length > 512 ||
    query.includes("..") ||
    /[\\:\x00-\x1f]/.test(query) ||
    query.startsWith("/") ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !/^[a-z0-9_]{2,24}$/.test(locale) ||
    (action === "members" && !/^[\w$]+(?:[./][\w$]+)*$/.test(query))
  )
    throw Error(
      "INVALID_QUERY: Check the action, query, locale and page range.",
    );
  // AOTA pack reader pattern. Keep archive parsing off the host thread.
  const result = await new Promise<Result>((resolve, reject) => {
    const worker = new Worker(join(cwd, "tools/inspect-game/query.mjs"), {
      workerData: { paths, q },
      execArgv: [],
    });
    const stop = () => {
      void worker.terminate();
      reject(Error("QUERY_CANCELLED: Inspection stopped."));
    };
    signal?.addEventListener("abort", stop, { once: true });
    worker.once("message", resolve);
    worker.once("error", (e) => reject(Error("INSPECT_FAILED: " + String(e))));
    worker.once("exit", () => {
      signal?.removeEventListener("abort", stop);
      reject(Error("INSPECT_FAILED: Reader stopped."));
    });
  });
  if (result.classFile && paths.javap) {
    const file = result.classFile;
    const type = query.replace(/\.class$/, "").replaceAll("/", ".");
    const proc = await runProcess(
      paths.javap,
      ["-p", "-classpath", file, type],
      { cwd: dirname(file), signal, timeoutMs: 15000 },
    );
    if (proc.code !== 0)
      throw Error("JAVAP_FAILED: " + proc.stderr.slice(-1000));
    Object.assign(result, paginate(proc.stdout.trimEnd().split(/\r?\n/), q));
  }
  return result;
}
