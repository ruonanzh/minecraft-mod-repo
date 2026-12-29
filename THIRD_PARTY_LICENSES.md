# Third-party components

| Component | Bundled files | License and source |
|---|---|---|
| smol-toml 1.9.1 | The CommonJS distribution in `vendor/smol-toml/` reads mod manifests. | BSD-3-Clause. See `vendor/smol-toml/LICENSE` and the [upstream project](https://github.com/squirrelchat/smol-toml). |
| NeoForge Documentation | Original pages in `docs/wiki/neoforged/`. | [MIT](docs/wiki/neoforged/LICENSE). See the [upstream revision](https://github.com/neoforged/Documentation/tree/4c781b98d92255a88afce8d311516d8e7a83a4db). |
| Minecraft Resourcepack Editor | Model resolution, geometry and element editing in `scripts/model-editor/vendor/`. | [MIT](scripts/model-editor/vendor/keksi2k.LICENSE). [Source](https://github.com/keksi2k/minecraft-resourcepack-editor/tree/94bff13ecc2899829f8091845a36578635965511/src). |
| AsteraStudio | Face picking in `scripts/model-editor/vendor/`. | [MIT](scripts/model-editor/vendor/astera.LICENSE). [Source](https://github.com/AstarWorks/AsteraStudio/blob/7d9305c567d63aac5de51c323043c39f412525c5/app/utils/three/face-picker.ts). |
| Three.js r180 | The editor and preview bundles include camera and geometry code. | [MIT](scripts/model-editor/vendor/three.LICENSE). [Source](https://github.com/mrdoob/three.js/tree/r180). |
| minecraft-builder-skill 0.1.0 | Adapted recipe runner, recipe guide and upstream example under `tools/structure/`, `docs/structure/` and `reference/structure/`. | [Apache-2.0](vendor/structure/builder.LICENSE). [Source](https://github.com/mattzh72/minecraft-builder-skill). |
| Lodestone 0.6.0 | Structure and block references, Node library, [default pack](vendor/structure/pack.LICENSE) and shared browser renderer. | [MIT](vendor/structure/lodestone.LICENSE). [Source](https://github.com/mattzh72/lodestone/tree/dc777081417cf5ca441891eb2f8d56b006702eb6). |
| Three.js r164, gl-matrix, pako, md5, charenc, crypt and is-buffer | The structure bundles carry their notices. Rebuild with `npm ci` and `npm run build` in `scripts/structure/`. | See the notices in `vendor/structure/lodestone.mjs` and `editors/minecraft_mod_page/structure.js`. |
