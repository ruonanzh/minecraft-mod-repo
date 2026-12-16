import { spawnSync } from "node:child_process";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { zip } from "./fixture-zip.mjs";
import { openZip } from "../.pi/lib/zip.ts";
import { decodePng, encodePng } from "../.pi/lib/art-png.ts";
import { checkLampAssets, tintPane } from "../.pi/lib/lamp-assets.ts";
import { tintProject } from "../tools/mod-dev/tint-pane.ts";
const source = fileURLToPath(
  new URL("../reference/pi-lamp/src/main/resources/", import.meta.url),
);
const files = Object.fromEntries(
  fs
    .readdirSync(source, { recursive: true })
    .filter((f) => fs.statSync(join(source, f)).isFile())
    .map((f) => [f.replaceAll("\\", "/"), fs.readFileSync(join(source, f))]),
);
const pane = "assets/pi_lamp/textures/block/honey.png";
const model = "assets/pi_lamp/models/block/lamp_on.json";
const check = (overrides) =>
  checkLampAssets(openZip(zip({ ...files, ...overrides })), "pi_lamp");
test("RGBA round trip and tint preserve dimensions and every alpha byte", () => {
  const rgba = Buffer.from(
    Array.from({ length: 37 * 23 * 4 }, (_, i) => i % 251),
  );
  const png = encodePng({ width: 37, height: 23, rgba });
  const out = decodePng(png);
  assert.deepEqual([out.width, out.height, out.rgba], [37, 23, rgba]);
  const changed = decodePng(tintPane(png));
  for (let i = 0; i < rgba.length; i += 4) {
    const y = Math.round(
      0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2],
    );
    assert.deepEqual(
      [...changed.rgba.subarray(i, i + 4)],
      [
        Math.round(0.65 * y),
        Math.round(0.92 * y),
        Math.min(255, Math.round(1.23 * y)),
        rgba[i + 3],
      ],
    );
  }
});
test("lamp state, held model, slots and PNGs are resolved from the archive", () => {
  check({});
  check({ [pane]: tintPane(files[pane]) });
  checkLampAssets(openZip(zip({ "Other.class": "demo" })), "demo");
  const bad = decodePng(files[pane]);
  bad.rgba[3] = 128;
  for (const override of [
    { [pane]: encodePng(bad) },
    { [pane]: files[pane].subarray(0, -12) },
    { [pane]: encodePng({ width: 8, height: 32, rgba: bad.rgba }) },
    {
      "assets/pi_lamp/models/item/waystation_lamp.json": JSON.stringify({
        parent: "pi_lamp:block/lamp_on",
      }),
    },
    { "assets/pi_lamp/blockstates/waystation_lamp.json": "{}" },
    ...[
      ["minecraft:block/block", "pi_lamp:block/lamp_on"],
      ["#pane", "#missing"],
      ["block/honey", "block/missing"],
      ["block/honey", "block/slate"],
      ["block/honey", "block/../honey"],
    ].map(([from, to]) => ({
      [model]: files[model].toString().replace(from, to),
    })),
  ])
    assert.throws(() => check(override));
  const missing = { ...files };
  delete missing[pane];
  assert.throws(() => checkLampAssets(openZip(zip(missing)), "pi_lamp"));
});
test("only tint the copied lit pane, reject unrelated edits and hard links", (t) => {
  const cwd = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "tint-")));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const dir = join(cwd, "your_mods/demo/src/main/resources");
  fs.cpSync(source, dir, { recursive: true });
  const file = join(dir, pane);
  assert.throws(() => tintProject(cwd, "../reference"));
  const manifest = join(dir, "META-INF/neoforge.mods.toml");
  const original = fs.readFileSync(manifest);
  fs.writeFileSync(
    manifest,
    original.toString().replaceAll("pi_lamp", "other"),
  );
  assert.throws(() => tintProject(cwd, "demo"), /WRONG_PROJECT/);
  assert.deepEqual(fs.readFileSync(file), files[pane]);
  fs.writeFileSync(manifest, original);
  const cli = fileURLToPath(
    new URL("../tools/mod-dev/run.ts", import.meta.url),
  );
  for (let i = 0; i < 2; i++) {
    const result = spawnSync(process.execPath, [cli, "tint-pane", "demo"], {
      cwd,
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /PASS/);
  }
  for (const [name, data] of Object.entries(files))
    assert.deepEqual(
      fs.readFileSync(join(dir, name)),
      name === pane ? tintPane(data) : data,
    );
  fs.writeFileSync(file, "edited");
  assert.throws(() => tintProject(cwd, "demo"));
  assert.equal(fs.readFileSync(file, "utf8"), "edited");
  fs.writeFileSync(file, files[pane]);
  fs.linkSync(file, join(cwd, "other.png"));
  assert.throws(() => tintProject(cwd, "demo"));
});
