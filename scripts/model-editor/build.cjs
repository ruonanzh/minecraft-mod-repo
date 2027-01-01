// Maintainer build: npm ci && npm run build in scripts/model-editor/.
const { buildSync } = require("esbuild");
const { readFileSync } = require("node:fs");
const licenses = ["keksi2k", "astera", "three"]
  .map((lib) => readFileSync(__dirname + "/vendor/" + lib + ".LICENSE", "utf8"))
  .join("\n")
  .replaceAll("\r\n", "\n");
function bundle(source, outfile, platform) {
  buildSync({
    absWorkingDir: __dirname,
    entryPoints: [source],
    loader: { ".css": "text" },
    // The editor and the offline preview need geometry, not WebGL shaders.
    alias: { three: "three/src/Three.Core.js" },
    outfile,
    bundle: true,
    platform,
    format: platform === "node" ? "esm" : "iife",
    target: "es2022",
    minify: true,
    legalComments: "none",
    banner: { js: "/*\n" + licenses + "*/" },
  });
}
bundle("model.ts", "../../vendor/minecraft-model/render.js", "node");
bundle("app.ts", "../../editors/minecraft_model/app.js", "browser");
bundle("entity.ts", "../../editors/minecraft_entity/app.js", "browser");
