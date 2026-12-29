import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

test("the local builder generates a 1.21.1 structure and rebuilds a modified recipe", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "structure builder "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const dir = join(cwd, "your_mods", "sample");
  mkdirSync(dir, { recursive: true });
  const recipe = join(dir, "stone arch.mjs");
  const runner = resolve(
    import.meta.dirname,
    "../tools/structure/run-build.mjs",
  );
  const run = (...args) =>
    JSON.parse(
      execFileSync(process.execPath, [runner, recipe, "--json", ...args], {
        cwd,
        encoding: "utf8",
      }),
    );
  const draw = (height) =>
    writeFileSync(
      recipe,
      `
    export default function (api) {
      const structure = api.createStructure([3, ${height}, 1]);
      for (const x of [0, 2]) api.line(structure, [x, 0, 0], [x, ${height - 1}, 0], 'minecraft:stone');
      api.setBlock(structure, [1, ${height - 1}, 0], 'minecraft:oak_log[axis=x]');
      return structure;
    }
  `,
    );
  draw(3);
  const first = run();
  assert.equal(
    first.nbtPath,
    join(dir, "minecraft-builds", "stone-arch", "stone-arch.nbt"),
  );
  const { NbtFile, Structure } =
    await import("../vendor/structure/lodestone.mjs");
  const read = (file) => NbtFile.read(readFileSync(file)).root;
  const nbt = read(first.nbtPath);
  assert.equal(nbt.getNumber("DataVersion"), 3955);
  assert.deepEqual(Structure.fromNbt(nbt).getSize(), [3, 3, 1]);
  assert.equal(Structure.fromNbt(nbt).getBlocks().length, 7);
  draw(5);
  const second = run(
    "--out-dir",
    join(dir, "exports"),
    "--name",
    "revised",
    "--data-version",
    "3465",
  );
  assert.equal(second.nbtPath, join(dir, "exports", "revised.nbt"));
  const revised = read(second.nbtPath);
  assert.equal(revised.getNumber("DataVersion"), 3465);
  assert.deepEqual(Structure.fromNbt(revised).getSize(), [3, 5, 1]);
  assert.equal(Structure.fromNbt(revised).getBlocks().length, 11);
});
