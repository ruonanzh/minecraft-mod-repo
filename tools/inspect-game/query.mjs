import { workerData, parentPort } from "node:worker_threads";
import { join } from "node:path";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { openZip } from "../../.pi/lib/zip.ts";
import { paginate } from "../../.pi/lib/inspect.ts";

const { paths, q } = workerData;
const {
  minecraftVersion: mc,
  loaderVersion: neo,
  launcherRoot: root,
  gradleHome,
} = paths;
const { action, query, locale = "en_us" } = q;
const folders = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => join(dir, d.name))
    : [];
const archives = [];
const add = (file) => {
  if (existsSync(file)) archives.push(file);
};
const rows = [],
  missing = [],
  source = [];
const base = join(root, "versions", mc, mc);
const key = query.toLowerCase();
const lang = "assets/minecraft/lang/" + locale + ".json";
const member = query.replace(/\.class$/, "").replaceAll(".", "/") + ".class";
const name = "neoforge-" + neo;
const cache = gradleHome && join(gradleHome, "caches");
const resources =
  action === "translate" ||
  action === "search" ||
  /^(assets|data)\//.test(query);
if (resources) {
  add(base + ".jar");
  if (!archives.length && cache)
    add(
      join(
        cache,
        "neoformruntime/artifacts",
        "minecraft_" + mc + "_client.jar",
      ),
    );
  if (!archives.length) missing.push("Minecraft client JAR");
}
if (action !== "translate") {
  const before = archives.length;
  if (cache && action !== "members") {
    const versions = join(
      cache,
      "modules-2/files-2.1/net.neoforged/neoforge",
      neo,
    );
    for (const folder of folders(versions))
      add(join(folder, name + "-sources.jar"));
  }
  // The project is disposable. NeoForm retains the combined mapped binary
  // and its input coordinates in the version-scoped Gradle user home.
  if (cache) {
    const home =
      paths.neoFormHome && existsSync(paths.neoFormHome)
        ? paths.neoFormHome
        : join(cache, "neoformruntime");
    const dir = join(home, "intermediate_results");
    const candidates = [];
    for (const entry of existsSync(dir) ? readdirSync(dir) : []) {
      const match = /^binaryWithNeoForge_([a-f0-9]{40})\.txt$/.exec(entry);
      if (!match) continue;
      const output = join(dir, entry.slice(0, -4) + "_output.jar");
      if (!existsSync(output)) continue;
      let metadata;
      try {
        metadata = JSON.parse(readFileSync(join(dir, entry), "utf8"));
      } catch {
        continue;
      }
      const input =
        metadata?.components?.["injectSource[0].cache-key"]?.annotation;
      if (
        metadata?.type !== "binaryWithNeoForge" ||
        metadata.hashValue !== match[1] ||
        typeof input !== "string"
      )
        continue;
      const path = input.replaceAll("\\", "/");
      if (
        path.includes("/mc-" + mc + "-neo-" + neo + "-mdg-") &&
        path.includes("/net.neoforged/neoforge/" + neo + "/") &&
        path.endsWith("/" + name + "-universal.jar")
      )
        candidates.push(output);
    }
    if (candidates.length === 1) add(candidates[0]);
    else if (candidates.length > 1)
      missing.push("Unique mapped development JAR");
  }
  if (archives.length === before && (!resources || action === "search"))
    missing.push("Matching development JAR");
}
function translate(buffer, path) {
  source.push(path);
  for (const [id, value] of Object.entries(JSON.parse(buffer.toString())))
    if ((id + " " + value).toLowerCase().includes(key))
      rows.push(id + " = " + value);
}
if (
  action === "translate" &&
  locale !== "en_us" &&
  existsSync(base + ".json")
) {
  const index = JSON.parse(readFileSync(base + ".json", "utf8")).assetIndex?.id;
  if (/^\d+$/.test(index)) {
    const path = join(root, "assets/indexes", index + ".json");
    if (existsSync(path)) {
      const hash = JSON.parse(readFileSync(path, "utf8")).objects?.[
        lang.slice(7)
      ]?.hash;
      if (/^[a-f0-9]{40}$/.test(hash)) {
        const file = join(root, "assets/objects", hash.slice(0, 2), hash);
        if (existsSync(file)) {
          const data = readFileSync(file);
          if (createHash("sha1").update(data).digest("hex") !== hash)
            throw Error("ASSET_HASH_MISMATCH");
          translate(data, file + "!" + lang);
        }
      }
    }
  }
}
let classFile;
for (const file of archives) {
  if (action === "translate" && source.length) break;
  const zip = openZip(file);
  if (action === "search") {
    source.push(file);
    for (const item of zip.names)
      if (item.toLowerCase().includes(key))
        rows.push("[" + source.length + "] " + item);
  } else if (action === "translate" && zip.names.includes(lang)) {
    translate(zip.read(lang), file + "!" + lang);
    break;
  } else if (action === "members" && zip.names.includes(member)) {
    source.push(file + "!" + member);
    classFile = file;
    if (!paths.javap) missing.push("JDK javap");
    break;
  } else if (action === "read" && zip.names.includes(query)) {
    source.push(file + "!" + query);
    if (!/\.(json|mcmeta|java|toml|txt|properties|glsl|vsh|fsh)$/i.test(query))
      rows.push("Binary entry. " + zip.read(query).length + " bytes.");
    else {
      const data = zip.read(query).toString();
      const content = query.endsWith(".json")
        ? JSON.stringify(JSON.parse(data), null, 2)
        : data;
      for (const [i, line] of content.split(/\r?\n/).entries())
        rows.push(i + 1 + " " + line);
    }
    break;
  }
}
if (!source.length && action !== "search")
  missing.push(
    action === "translate" ? lang : action === "members" ? member : query,
  );
parentPort.postMessage({ ...paginate(rows, q), source, missing, classFile });
