import fs from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { download, safe } from "./runtime-files.ts";

const packages = [
  {
    name: "modlens-mcp-1.6.30.tgz",
    url: "https://registry.npmjs.org/@creeperhost/modlens-mcp/-/modlens-mcp-1.6.30.tgz",
    size: 1036396,
    sha256: "fc14161d55a403b853846c151d1e4467dd3ab59e36df6667266b0f107d64e1c3",
    target: "runtime",
  },
  {
    name: "zod-3.25.76.tgz",
    url: "https://registry.npmjs.org/zod/-/zod-3.25.76.tgz",
    size: 583600,
    sha256: "9e1f1a05f0dd0c1dab64ee91ceb9bf55cd44d35368c70edda80a2fdc70a88377",
    target: "node_modules/zod",
  },
];

export function modLensMissing(root: string) {
  return packages.filter(pin => {
    const file = join(root, "bootstrap", pin.name);
    const stat = safe(file);
    return !stat?.isFile() || stat.size !== pin.size ||
      createHash("sha256").update(fs.readFileSync(file)).digest("hex") !== pin.sha256;
  }).map(pin => pin.name);
}

export async function prepareModLens(root: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (!modLensMissing(root).length) return;
  // Scope the system CA store to this download. Leave the host's trust settings unchanged.
  // The Pi Desktop extension runs in an Electron utility process.
  const node = process.versions.electron ? "node" : process.execPath;
  await promisify(execFile)(node, [
    "--use-system-ca", fileURLToPath(import.meta.url), "--download", root,
  ], { windowsHide: true, signal, timeout: 180000 });
  if (modLensMissing(root).length) throw Error("MODLENS_DOWNLOAD_INCOMPLETE");
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === "--download") {
  void Promise.all(packages.map(pin =>
    download(join(process.argv[3], "bootstrap", pin.name), pin)
  )).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}

// Only extract verified bytes into a fresh, disposable directory. No npm lifecycle scripts.
export async function extractModLens(root: string, temp: string, signal?: AbortSignal) {
  const tar = process.platform === "win32"
    ? join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe")
    : "/usr/bin/tar";
  for (const pin of packages) {
    const file = join(root, "bootstrap", pin.name);
    if (safe(file)?.size !== pin.size) throw Error("MODLENS_SIZE");
    const input = fs.readFileSync(file);
    if (createHash("sha256").update(input).digest("hex") !== pin.sha256)
      throw Error("MODLENS_DIGEST");
    const cwd = join(temp, pin.target);
    fs.mkdirSync(cwd, { recursive: true });
    const archive = join(temp, pin.name);
    fs.writeFileSync(archive, input, { flag: "wx" });
    await promisify(execFile)(tar, ["-xzf", archive, "--strip-components=1"], {
      cwd, signal, windowsHide: true, timeout: 30000,
    });
  }
}
