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
import { connectivity, forRing } from "../tools/structure/geometry.mjs";
import { reachability } from "../tools/structure/reachability.mjs";
import {
  BlockState,
  NbtCompound,
  NbtFile,
  NbtString,
  Structure,
} from "../vendor/structure/lodestone.mjs";

// Exercise the same recipe API that the standalone CLI hands to the author.
function buildSample(t, body) {
  const cwd = mkdtempSync(join(tmpdir(), "recipe geometry "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const recipe = join(cwd, "sample.mjs");
  writeFileSync(recipe, `
    import assert from "node:assert/strict";
    export default function (api) {
      const s = api.createStructure([9, 3, 9]);
      ${body}
      return s;
    }
  `);
  const runner = resolve(import.meta.dirname, "../tools/structure/run-build.mjs");
  const { nbtPath } = JSON.parse(execFileSync(process.execPath, [runner, recipe, "--json"], {
    cwd, encoding: "utf8", stdio: "pipe",
  }));
  return Structure.fromNbt(NbtFile.read(readFileSync(nbtPath)).root);
}

test("the builder keeps underscores in explicit names and keeps automatic slugs compatible", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "named structure "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const recipe = join(dir, "house.mjs");
  writeFileSync(recipe, `
    export default function (api) {
      const structure = api.createStructure([1, 1, 1]);
      api.setBlock(structure, [0, 0, 0], "stone");
      return { structure, metadata: { name: "way_station" } };
    }
  `);
  const cli = resolve(import.meta.dirname, "../tools/structure/run-build.mjs");
  const output = (...args) => JSON.parse(execFileSync(process.execPath,
    [cli, recipe, "--out-dir", dir, "--json", ...args], { encoding: "utf8" }));
  const auto = output();
  assert.equal(auto.nbtPath, join(dir, "way-station.nbt"));
  const named = output("--name", "way_station");
  assert.equal(named.nbtPath, join(dir, "way_station.nbt"));
  assert.equal(named.name, "way_station");
  assert.deepEqual(readFileSync(named.nbtPath), readFileSync(auto.nbtPath));
  assert.equal(output("--name=way_station").nbtPath, named.nbtPath);
  assert.equal(output("--name", "../Other Shop").nbtPath, join(dir, "other-shop.nbt"));
});

test("recipe checks foot positions on the placed part in scene coordinates", (t) => {
  const result = buildSample(
    t,
    `
    const part = api.createStructure([3, 2, 1]);
    api.fill(part, [0, 0, 0], [2, 0, 0], 'oak_planks');
    const floor = api.heightmap([9, 9], () => 0);
    const house = api.placeOnTerrain(s, part, floor, {at:[2, 4], foundation:'stone'});
    const goal = house.toWorld([2, 1, 0]);
    assert.deepEqual(goal, [4, 2, 4]);
    const r = api.reachability(s, {start:[2, 2, 4], targets:[goal]});
    assert.equal(r.targets[0].reachable, true);
    assert.equal(r.reachableCount, 3);
  `,
  );
  assert.equal(result.getBlock([4, 1, 4]).state.getName().path, "oak_planks");
});

test("recipe tests routes, not straight-line proximity", (t) => {
  buildSample(t, `
    api.fill(s, [0, 0, 0], [2, 0, 0], 'stone');
    api.setBlock(s, [3, 1, 0], 'stone');
    const opts = {start:[0,1,0],targets:[[1,1,0],[3,2,0],[0,1,2]]};
    const r = api.reachability(s,opts);
    assert.deepEqual(r.targets.map(t=>t.reachable),[true,true,false]);
    assert.equal(r.targets[2].reason, "NO_SUPPORT");
    assert.equal(r.reachableCount,4);
    api.setBlock(s,[2,2,0],'stone');
    const blocked=api.reachability(s,opts);
    assert.deepEqual(blocked.targets[1].nearestReachable,[1,1,0]);
    assert.equal(blocked.targets[1].reachable,false);
    assert.throws(()=>api.reachability(s,{start:[0,1,0],targets:[]}),/target/);
  `,
  );
});

test("recipe pick keeps weighted choices stable across visits and respects zero weights", (t) => {
  const structure = buildSample(t, `
    const slab = { name: "oak_slab", properties: { type: "top" } };
    const mix = [[0, "air"], [0.75, slab], [0.25, "stone"]];
    const choices = Array.from({ length: 1024 }, (_, x) => api.pick(x, 1, -3, mix));
    const slabs = choices.filter(block => block === slab).length;
    assert.ok(slabs > 680 && slabs < 850);
    for (let x = choices.length - 1; x >= 0; x--) {
      assert.notEqual(choices[x], "air");
      assert.equal(api.pick(x, 1, -3, mix), choices[x]);
    }
    assert.throws(() => api.pick(0, 0, 0, [[0, "air"]]), /positive total weight/);
    assert.equal(api.pick(1, 0, 0, [[Number.MIN_VALUE, "stone"]]), "stone");
    assert.throws(() => api.pick(0, 0, 0, [[-1, "air"], [2, "stone"]]), /weight/);
    api.setBlock(s, [1, 1, 1], api.pick(1, 1, 1, [[2, slab]]));
  `);
  assert.equal(structure.getBlock([1, 1, 1]).state.toString(), "minecraft:oak_slab[type=top]");
});

test("recipe randomAt gives repeatable variation and preserves earlier material choices", (t) => {
  buildSample(t, `
    const entries = [[3, "stone"], [2, "clay"], [1, "sand"]];
    const choices = [-10, 0, 1, 23, 42, 99].map(x => api.pick(x, 1, -3, entries));
    assert.deepEqual(choices, ["stone", "stone", "stone", "sand", "stone", "stone"]);
    const sample = api.randomAt(-3, 2, 8);
    assert.equal(api.randomAt(-3.1, 2.1, 8.1), sample);
    for (const xyz of [[-4, 2, 8], [-3, 1, 8], [-3, 2, 9]]) {
      const r = api.randomAt(...xyz);
      assert.ok(r >= 0 && r < 1);
      assert.notEqual(r, sample);
      assert.equal(api.pick(...xyz, [[1, "sand"], [1, "stone"]]), r < 0.5 ? "sand" : "stone");
    }
    assert.equal(api.randomAt(-3, 2, 8), sample);
    api.setBlock(s, [0, 0, 0], choices[0]);
  `);
});

test("recipe outline follows curved edges, keeps corners connected and respects holes", (t) => {
  const structure = buildSample(t, `
    const cells = [];
    api.forDisk([4, 4], 3.5, ({ x, z }) => cells.push([x, z]));
    const rim = api.outline([...cells, cells[0]]);
    assert.equal(rim.length, 24);
    assert.equal(new Set(rim.map(String)).size, 24);
    for (const [x, z] of rim) api.setBlock(s, [x, 0, z], "stone");
    const square = [];
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) {
      if (x || z) square.push([x, z]);
    }
    const edges = api.outline(square);
    assert.equal(edges.length, 24 + 8);
    assert.ok(edges.some(([x, z]) => x === -1 && z === -1));
    assert.deepEqual(api.outline([]), []);
    assert.throws(() => api.outline([[1, 0.5]]), /integer/);
  `);
  assert.equal(structure.getBlocks().length, 24);
  assert.equal(structure.getBlock([4, 0, 4]), null);
  assert.equal(structure.getBlock([2, 0, 2]).state.getName().path, "stone");
});

test("recipe connectivity counts edge neighbors only and reports isolated cells separately", (t) => {
  buildSample(t, `
    const cells = [[-1, 0], [0, 0], [1, 0], [1, 0], [2, 1]];
    const result = api.connectivity(cells);
    assert.equal(result.components, 2);
    assert.deepEqual(result.groups.map(g => g.length).sort(), [1, 3]);
    assert.deepEqual(result.endpoints.sort(), [[-1, 0], [1, 0]]);
    assert.deepEqual(result.isolated, [[2, 1]]);
    assert.deepEqual(api.connectivity([]), { components: 0, groups: [], endpoints: [], isolated: [] });
    assert.throws(() => api.connectivity([[1, 2, 3]]), /integer/);
    const thin = [], disk = [];
    api.forRing([0, 0], { innerRadius: 6.3, outerRadius: 7.15 }, ({ x, z }) => thin.push([x, z]));
    const gaps = api.connectivity(thin);
    assert.equal(gaps.components, 16);
    assert.equal(gaps.endpoints.length, 32);
    api.forDisk([0, 0], 7.3, ({ x, z }) => disk.push([x, z]));
    const continuous = api.connectivity(api.outline(disk));
    assert.equal(continuous.components, 1);
    assert.deepEqual(continuous.endpoints, []);
    assert.deepEqual(continuous.isolated, []);
    api.setBlock(s, [0, 0, 0], "stone");
  `);
});

test("recipe forRing supports fractional walls, exact boundaries and gaps", (t) => {
  const structure = buildSample(t, `
    let visits = 0;
    api.forRing([4, 4], { innerRadius: 2, outerRadius: 2.5 }, ({x, z, distance, angle}) => {
      assert.equal(distance, Math.hypot(x - 4, z - 4));
      assert.equal(angle, Math.atan2(z - 4, x - 4));
      visits++;
      if (x !== 6) api.setBlock(s, [x, 0, z], "stone");
    });
    assert.equal(visits, 8);
    api.forRing([4, 4], { innerRadius: 1.95, outerRadius: 2 }, ({x, z}) => {
      api.setBlock(s, [x, 1, z], "glass");
    });
  `);
  assert.equal(structure.getBlocks().length, 10);
  assert.equal(structure.getBlock([6, 0, 5]), null);
  assert.equal(structure.getBlock([6, 0, 4]), null);
  assert.equal(structure.getBlock([6, 1, 4]).state.getName().path, "glass");
});

test("recipe forDisk visits each cell once and supports half-block centers", (t) => {
  const structure = buildSample(t, `
    const cells = [];
    api.forDisk([3.5, 3.5], 1, ({x, z}) => cells.push([x, z]));
    assert.deepEqual(cells.sort(), [[3,3],[3,4],[4,3],[4,4]]);
    api.forDisk([4, 4], 2, ({x, z, distance}) => {
      api.setBlock(s, [x, 0, z], distance === 0 ? "sand" : "stone");
    });
  `);
  assert.equal(structure.getBlocks().length, 13);
  assert.equal(structure.getBlock([4, 0, 4]).state.getName().path, "sand");
});

test("recipe curve follows waypoints, bends smoothly and measures finite segments", (t) => {
  const structure = buildSample(t, `
    const line = api.curve([[0, 0], [8, 0]]);
    assert.equal(line.distance(1.1, 0), 0);
    assert.equal(line.distance(11, 4), 5);
    const path = api.curve([[0, 0], [2, 4], [6, 4], [8, 0]]);
    assert.equal(path.distance(2, 4), 0);
    assert.equal(path.distance(8, 0), 0);
    assert.equal(path.distance(4, 4.5), 0);
    assert.ok(path.distance(4, 4) > 0.4);
    assert.equal(api.curve([[1, 1], [1, 1]]).distance(4, 5), 5);
    assert.throws(() => api.curve([[0, 0]]), /at least two/);
    for (let x = 0; x < 9; x++) {
      if (path.distance(x, 4) < 0.1) api.setBlock(s, [x, 0, 4], "gravel");
    }
  `);
  assert.equal(structure.getBlocks().length, 2);
});

test("interleaved single-block reads and writes leave unrelated blocks untouched", () => {
  let reads = 0;
  const untouched = {
    pos: [0, 0, 0],
    get state() {
      reads++;
      return 0;
    },
  };
  const s = new Structure([3, 1, 1], [new BlockState("stone")], [untouched]);
  reads = 0;
  for (const block of ["oak_planks", "air", "spruce_planks"]) {
    s.addBlock([1, 0, 0], block);
    assert.equal(s.getBlock([1, 0, 0]).state.getName().path, block);
    assert.equal(s.getBlock([2, 0, 0]), null);
  }
  assert.equal(reads, 0, "a coordinate lookup converted an unrelated block");
});

test("single lookups agree with block order, replacements and NBT round trips", () => {
  const s = new Structure([2, 3, 4]);
  const pos = [1, 2, 3];
  s.addBlock(pos, "stone").addBlock([0, 0, 0], "air");
  assert.deepEqual(s.getBlock(pos), s.getBlocks()[0]);
  const data = new NbtCompound().set("id", new NbtString("minecraft:barrel"));
  s.addBlock(pos, "barrel", { facing: "north" }, data);
  const barrel = s.getBlock(pos);
  assert.equal(barrel.state.toString(), "minecraft:barrel[facing=north]");
  assert.equal(barrel.nbt.getString("id"), "minecraft:barrel");
  const copy = Structure.fromNbt(NbtFile.read(s.writeNbt()).root);
  for (const field of [s, s.clone(), copy]) {
    assert.equal(field.getBlock([2, 0, 0]), null);
    assert.equal(field.getBlock([0, 0, -1]), null);
    assert.deepEqual(field.getBlock(pos), barrel);
    assert.deepEqual(
      field.getBlocks().map((block) => block.pos),
      [pos, [0, 0, 0]],
    );
    assert.deepEqual(field.getBlock(pos), field.getBlocks()[0]);
    field.addBlock(pos, "stone");
    assert.equal(field.getBlock(pos).nbt, undefined);
  }
});

test("the exported island lighthouse has a usable gallery", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "island lighthouse "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const runner = resolve(import.meta.dirname, "../tools/structure/run-build.mjs");
  const recipe = resolve(import.meta.dirname, "../reference/structure/island-lighthouse.mjs");
  const { nbtPath } = JSON.parse(
    execFileSync(process.execPath, [runner, recipe, "--out-dir", dir, "--json"], {
      encoding: "utf8",
    }),
  );
  const scene = Structure.fromNbt(NbtFile.read(readFileSync(nbtPath)).root);

  await t.test("the stone path leads to the full walkway around the lantern room", () => {
    const targets = [];
    forRing([29, 36], { innerRadius: 4.5, outerRadius: 6.95 }, ({ x, z }) => {
      targets.push([x, 43, z]);
    });
    const route = reachability(scene, { start: [40, 10, 36], targets, openDoors: true });
    assert.equal(route.targets.filter(target => target.reachable).length, targets.length);
  });

  for (const y of [43, 44]) {
    await t.test(`the iron railing forms a closed loop at Y=${y}`, () => {
      const bars = scene.getBlocks().filter(({ pos: [x, h, z], state }) => {
        const radius = Math.hypot(x - 29, z - 36);
        return h === y && radius > 4.5 && radius < 9 && state.getName().path === "iron_bars";
      });
      const cells = bars.map(({ pos: [x, , z] }) => [x, z]);
      assert.equal(connectivity(cells).components, 1);
      const sides = ["north", "south", "east", "west"];
      for (const { pos, state } of bars) {
        const properties = state.getProperties();
        assert.equal(sides.filter(k => properties[k] === "true").length, 2, pos.join(","));
      }
    });
  }
});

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
