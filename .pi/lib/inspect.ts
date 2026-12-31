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
export type Query = {
  scope: "api" | "code" | "data";
  action: string;
  query: string;
  offset?: number;
  limit?: number;
  locale?: string;
  member?: string;
};
interface Result {
  page: string[];
  next: number | null;
  total: number;
  source: string[];
  missing: string[];
  classFile?: string;
  className?: string;
  ambiguous?: boolean;
  notFound?: boolean;
}
export function memberRows(output: string, member?: string) {
  const lines = output.trimEnd().split(/\r?\n/);
  if (!member) return lines;
  const key = member.toLowerCase();
  return lines.filter((line) => {
    // Match the declaration name, never a return type, parameter or throws clause.
    const name = /([\w$]+)(?:\(|;$)/.exec(line)?.[1];
    return name?.toLowerCase().includes(key);
  });
}

export function paginate(rows: Iterable<string>, q: Query) {
  const start = q.offset ?? 0;
  const page: string[] = [];
  let bytes = 0;
  let total = 0;
  for (const row of rows) {
    // Count all hits but retain only the requested page of source lines.
    if (total++ < start || page.length >= (q.limit ?? 40) || bytes > 24000)
      continue;
    const line = row.length > 2000 ? row.slice(0, 2000) + "..." : row;
    bytes += Buffer.byteLength(line) + 1;
    if (bytes > 24000) continue;
    page.push(line);
  }
  return {
    page,
    total,
    next: start + page.length < total ? start + page.length : null,
  };
}
const actions = {
  api: ["search", "members"],
  code: ["search", "search_source", "read"],
  data: ["search", "read", "translate"],
};

export function entryScope(path: string) {
  if (path.endsWith(".class")) return "api";
  if (path.endsWith(".java")) return "code";
  return "data";
}

export async function inspectGame(
  paths: Paths,
  q: Query,
  signal?: AbortSignal,
  cwd = process.cwd(),
) {
  signal?.throwIfAborted();
  const { scope, query, action, offset = 0, limit = 40, locale = "en_us" } = q;
  if (!actions[scope]?.includes(action))
    throw Error(
      "INVALID_QUERY: Available actions: " + actions[scope]?.join(", ") + ".",
    );
  if (
    typeof query !== "string" ||
    !query.trim() ||
    query.length > 512 ||
    /[\x00-\x1f]/.test(query) ||
    (action !== "search_source" &&
      (query.includes("..") || /[\\:]/.test(query) || query.startsWith("/"))) ||
    (q.member !== undefined &&
      (action !== "members" ||
        typeof q.member !== "string" ||
        !/^[\w$]{0,512}$/.test(q.member))) ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !/^[a-z0-9_]{2,24}$/.test(locale) ||
    (action === "members" && !/^[\w$]+(?:[./][\w$]+)*$/.test(query))
  )
    throw Error(
      "INVALID_QUERY: Check the action, query, member, locale and page range.",
    );
  if (action === "read" && entryScope(query) !== scope)
    throw Error(
      scope === "code"
        ? "INVALID_QUERY: Supply the exact path of a NeoForge .java source file."
        : "INVALID_QUERY: Supply an exact game resource path, such as a recipe or loot table JSON file.",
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
  if (result.classFile && result.className && paths.javap) {
    const file = result.classFile;
    const type = result.className;
    const proc = await runProcess(
      paths.javap,
      ["-p", "-classpath", file, type],
      { cwd: dirname(file), signal, timeoutMs: 15000 },
    );
    if (proc.code !== 0)
      throw Error("JAVAP_FAILED: " + proc.stderr.slice(-1000));
    Object.assign(result, paginate(memberRows(proc.stdout, q.member), q));
  }
  return result;
}
