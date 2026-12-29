// Maintainers only: npm ci && npm run build in scripts/structure.
import { buildSync } from "esbuild";
import { readFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { basename } from "node:path";

process.chdir(import.meta.dirname);
const src = "node_modules/@mattzh72/lodestone";
const licenseFiles = [
  "@mattzh72/lodestone/LICENSE",
  "@mattzh72/lodestone/assets/default-pack/LICENSE.md",
  "three/LICENSE",
  "gl-matrix/LICENSE.md",
  "pako/LICENSE",
  "md5/LICENSE",
  "charenc/LICENSE.mkd",
  "crypt/LICENSE.mkd",
  "is-buffer/LICENSE",
];
const licenses = licenseFiles
  .map((f) => f + "\n" + readFileSync("node_modules/" + f, "utf8"))
  .join("\n\n")
  .replaceAll("\r\n", "\n");
const common = {
  absWorkingDir: import.meta.dirname,
  bundle: true,
  minify: true,
  target: "es2022",
  legalComments: "inline",
  banner: { js: "/*\n" + licenses + "\n*/" },
};
buildSync({
  ...common,
  entryPoints: [src + "/lib/index.js"],
  platform: "node",
  format: "esm",
  outfile: "../../vendor/structure/lodestone.mjs",
});
const pack = src + "/assets/default-pack";
const files = {};
for (const file of readdirSync(pack, {
  recursive: true,
  withFileTypes: true,
})) {
  if (!file.isFile() || file.name.endsWith(".md")) continue;
  const bytes = readFileSync(file.parentPath + "/" + file.name);
  files[basename(file.name)] = (
    file.name.endsWith(".png") ? bytes : gzipSync(bytes)
  ).toString("base64");
}
buildSync({
  ...common,
  entryPoints: ["viewer.js"],
  platform: "browser",
  format: "iife",
  define: {
    DEFAULT_PACK: JSON.stringify(files),
    // Use Lodestone's timer fallback. Embedded cards may never receive idle time.
    "globalThis.requestIdleCallback": "undefined",
  },
  outfile: "../../editors/minecraft_mod_page/structure.js",
});
