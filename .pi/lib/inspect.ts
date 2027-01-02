import { Worker } from "node:worker_threads";
import { join } from "node:path";
import { javap } from "./inspect-javap.ts";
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
  method?: string;
  parameterTypes?: string[];
  contains?: string;
  context?: number;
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
  declaredIn?: string;
  hasCode?: boolean;
  matches?: number;
}
// javap -s supplies erased parameter types, even for generic or varargs methods.
const primitives: Record<string, string> = {
  B: "byte",
  C: "char",
  D: "double",
  F: "float",
  I: "int",
  J: "long",
  S: "short",
  Z: "boolean",
};
function matchesParameters(line: string, types: string[]) {
  const args = /^\s+descriptor: \(([^)]*)\)/.exec(line)?.[1];
  if (args === undefined) return false;
  const parts = [...args.matchAll(/(\[*)(?:L([^;]+);|([BCDFIJSZ]))/g)];
  return (
    parts.length === types.length &&
    parts.every(([, dims, path, code], i) => {
      const name = path ? path.replaceAll("/", ".") : primitives[code];
      const simple = name.slice(name.lastIndexOf(".") + 1);
      const suffix = "[]".repeat(dims.length);
      return types[i] === name + suffix || types[i] === simple + suffix;
    })
  );
}

// javap indents declarations by two spaces and code by at least four.
// A switch or exception table can contain braces and blank lines.
export function methodCode(
  output: string,
  type: string,
  method: string,
  parameterTypes?: string[],
) {
  const rows: string[] = [];
  let parent: string | undefined;
  let keep = false;
  let hasCode = false;
  const lines = output.split(/\r?\n/);
  for (const [i, line] of lines.entries()) {
    if (!line.trim() || line.trimStart().startsWith("descriptor:")) continue;
    if (!line.startsWith(" ")) {
      keep = false;
      if (line.includes("class ") && line.endsWith("{")) {
        const header = line.replace(
          /<[^{}]*?> (?=extends |implements |\{)/,
          " ",
        );
        parent = / extends ([\w.$]+)/.exec(header)?.[1];
      }
    } else if (/^  \S/.test(line)) {
      const name = /^  static \{\};$/.test(line)
        ? "<clinit>"
        : /([\w.$]+)\(/.exec(line)?.[1];
      keep =
        name === (method === "<init>" ? type : method) &&
        (!parameterTypes || matchesParameters(lines[i + 1], parameterTypes));
    }
    if (!keep) continue;
    rows.push(line);
    if (line.trim() === "Code:") hasCode = true;
  }
  return { rows, parent, hasCode };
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

export const maxPageRows = 100;

export function paginate(rows: Iterable<string>, q: Query) {
  const start = q.offset ?? 0;
  const limit = Math.min(q.limit ?? 40, maxPageRows);
  const page: string[] = [];
  let bytes = 0;
  let total = 0;
  for (const row of rows) {
    // Count all hits but retain only the requested page of source lines.
    if (total++ < start || page.length >= limit || bytes > 24000)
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
// The declaration lookup is complete before filtering. A miss cannot select a superclass.
export function methodPage(rows: string[], q: Query) {
  if (q.contains === undefined) return paginate(rows, q);
  const context = q.context ?? 3;
  const selected: string[] = [];
  let matches = 0;
  let start = 0;
  while (start < rows.length) {
    let end = start + 1;
    while (end < rows.length && !/^  \S/.test(rows[end])) end++;
    const body = start + 2; // Skip the signature and Code: header.
    let next = body;
    for (let i = body; i < end; i++) {
      if (!rows[i].includes(q.contains)) continue;
      if (next === body) selected.push(rows[start]);
      matches++;
      // Print overlapping context only once, within this overload.
      next = Math.max(next, i - context);
      while (next < end && next <= i + context) selected.push(rows[next++]);
    }
    start = end;
  }
  return { ...paginate(selected, q), matches };
}
const actions = {
  api: ["search", "members"],
  code: ["search", "search_source", "read", "bytecode"],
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
  const method = q.method;
  if (
    (q.contains !== undefined || q.context !== undefined) &&
    (action !== "bytecode" ||
      (q.contains !== undefined &&
        (typeof q.contains !== "string" || !q.contains.trim())) ||
      (q.context !== undefined &&
        (!Number.isSafeInteger(q.context) || q.context < 0)))
  )
    throw Error(
      "INVALID_QUERY: For bytecode, supply nonempty contains text and an optional nonnegative integer context.",
    );
  if (
    q.parameterTypes !== undefined &&
    (action !== "bytecode" ||
      !Array.isArray(q.parameterTypes) ||
      q.parameterTypes.some(
        (name) =>
          typeof name !== "string" ||
          !/^[a-zA-Z_$][\w$]*(?:\.[a-zA-Z_$][\w$]*)*(?:\[\])*$/.test(name),
      ))
  )
    throw Error(
      "INVALID_QUERY: For bytecode, supply parameterTypes as an array of Java type names without generics.",
    );
  if (
    action === "bytecode"
      ? typeof method !== "string" ||
        !/^(?:[\w$]{1,512}|<init>|<clinit>)$/.test(method) ||
        typeof query !== "string" ||
        !/^[\w$]+(?:[./][\w$]+)*$/.test(query)
      : method !== undefined
  )
    throw Error(
      "INVALID_QUERY: Supply a Java class in query and an exact method name in method for bytecode.",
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
  if (action === "bytecode" && method) {
    return inspectMethod(paths, q, method, cwd, signal);
  }
  const result = await readArchive(paths, q, cwd, signal);
  if (result.classFile && result.className && paths.javap) {
    const output = await javap(
      paths.javap,
      result.classFile,
      result.className,
      q,
      signal,
    );
    Object.assign(result, paginate(memberRows(output, q.member), q));
  }
  return result;
}

async function readArchive(
  paths: Paths,
  q: Query,
  cwd: string,
  signal?: AbortSignal,
) {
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
  return result;
}

async function inspectMethod(
  paths: Paths,
  q: Query,
  method: string,
  cwd: string,
  signal?: AbortSignal,
): Promise<Result> {
  const lookup = (query: string) =>
    readArchive(
      paths,
      { ...q, scope: "api", action: "members", query },
      cwd,
      signal,
    );
  const first = await lookup(q.query);
  if (!paths.javap) return first;
  const seen = new Set<string>();
  let current = first;
  while (
    current.classFile &&
    current.className &&
    !seen.has(current.className)
  ) {
    const { className, classFile } = current;
    seen.add(className);
    const output = await javap(paths.javap, classFile, className, q, signal);
    const { rows, parent, hasCode } = methodCode(
      output,
      className,
      method,
      q.parameterTypes,
    );
    if (rows.length)
      return {
        ...current,
        ...methodPage(rows, q),
        declaredIn: className,
        hasCode,
      };
    if (method.startsWith("<") || !parent || parent.startsWith("java.")) break;
    current = await lookup(parent);
  }
  return first;
}
