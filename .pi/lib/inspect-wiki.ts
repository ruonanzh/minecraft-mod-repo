import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { inspectGame, Query } from "./inspect.ts";

type Result = Awaited<ReturnType<typeof inspectGame>>;

// Resolve actual hits, never a guessed class from unqualified search text.
function* entries(q: Query, result: Result) {
  const owner = result.declaredIn ?? result.className;
  if (owner) yield owner.replaceAll(".", "/");
  if (q.action === "read" && result.source.length) yield q.query;
  if (q.action === "search" || q.action === "search_source") {
    for (const row of result.page) {
      const path = /^\[\d+\] (\S+?\.(?:class|java))(?::\d+:|$)/.exec(row)?.[1];
      if (path) yield path;
    }
  }
}

export async function wikiLinks(cwd: string, q: Query, result: Result) {
  const pages: string[] = [];
  const topics: string[] = [];
  if (q.scope === "data") return { pages, topics };
  const seen = new Set<string>();
  for (const entry of entries(q, result)) {
    const type = entry.replace(/\.(class|java)$/, "").split("$")[0];
    const relative = /^net\/neoforged\/(neoforge\/(?:\w+\/)*\w+)$/.exec(
      type,
    )?.[1];
    if (!relative || seen.has(relative)) continue;
    seen.add(relative);
    const file = "docs/api/" + relative + ".md";
    if (existsSync(join(cwd, file))) pages.push(file);
    if (pages.length === 3) break;
  }
  if (pages.length) {
    // The topic guides own the mapping. Missing optional docs must not break inspection.
    const dir = "docs/api/topics";
    const names = await readdir(join(cwd, dir)).catch(() => []);
    for (const name of names.sort()) {
      if (!name.endsWith(".md")) continue;
      const text = await readFile(join(cwd, dir, name), "utf8").catch(() => "");
      if (
        pages.some((path) =>
          text.includes("(" + path.replace("docs/api/", "../") + ")"),
        )
      )
        topics.push(dir + "/" + name);
    }
  }
  return { pages, topics };
}
