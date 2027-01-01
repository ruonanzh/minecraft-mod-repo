import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { encodePng } from "../.pi/lib/png.ts";
import { createModel } from "../tools/entity-model/create.ts";
import { parseModel } from "../tools/entity-model/bbmodel.ts";

const texture = encodePng({
  width: 32,
  height: 32,
  rgba: Buffer.alloc(32 * 32 * 4, 155),
});
function draft() {
  return createModel({
    name: "fin",
    width: 32,
    height: 32,
    texture,
    bones: [
      {
        name: "body",
        pivot: [1, 3, 1],
        rotation: [1, 2, 3],
        cubes: [{ from: [-2, 0, -2], to: [4, 5, 3], uv: [0, 0] }],
      },
      {
        name: "tail",
        parent: "body",
        pivot: [2, 4, 0],
        cubes: [
          { from: [2, 3, -1], to: [7, 5, 1], mirror: true, inflate: 0.25 },
        ],
      },
    ],
    clips: [
      {
        name: "wave",
        length: 1,
        loop: true,
        tracks: [
          {
            bone: "tail",
            channel: "rotation",
            keys: [
              [1, 60, -4, 12, "catmullrom"],
              [0, 0, 0, 0],
            ],
          },
          { bone: "body", channel: "position", keys: [[0, 1, 2, 3]] },
          { bone: "body", channel: "scale", keys: [[0, 1, 2, 3]] },
        ],
      },
    ],
  });
}

test("a Blockbench draft retains its hierarchy, box UVs, relative pivots and numeric channels", () => {
  const raw = draft();
  assert.equal(raw.meta.model_format, "modded_entity");
  assert.equal(raw.meta.format_version, "5.0");
  assert.deepEqual(raw.outliner[0].children[1].children, [
    raw.elements[1].uuid,
  ]);
  assert.ok(
    raw.elements[1].uv_offset[1] >= 10,
    "automatic UV avoids the specified box",
  );
  assert.equal(raw.elements[0].faces.north.texture, 0);
  const m = parseModel(JSON.parse(JSON.stringify(raw)));
  assert.deepEqual(m.texture, texture);
  assert.deepEqual(
    m.bones.map((b) => [b.name, b.parent, b.pivot, b.rotation]),
    [
      ["body", undefined, [-1, 21, 1], [-1, -2, 3]],
      ["tail", "body", [-1, -1, -1], [0, 0, 0]],
    ],
  );
  assert.deepEqual(m.bones[1].cubes[0], {
    from: [-5, -1, -1],
    size: [5, 2, 2],
    uv: raw.elements[1].uv_offset,
    mirror: true,
    inflate: 0.25,
  });
  const [r, p, s] = m.clips[0].animations;
  assert.equal(r.bone, "tail");
  assert.equal(r.target, "minecraft:rotation");
  assert.deepEqual(r.keyframes[1], {
    timestamp: 1,
    target: [-60, 4, 12],
    interpolation: "minecraft:catmullrom",
  });
  assert.deepEqual(p.keyframes[0].target, [-1, 2, 3]);
  assert.deepEqual(s.keyframes[0].target, [1, 2, 3]);
  assert.deepEqual(m.warnings, []);
});

test("an angled cube has its own pivot and an absent bone stays visible in warnings", () => {
  const raw = draft();
  raw.elements[1].origin = [3, 3, 0];
  raw.elements[1].rotation = [0, 45, 0];
  raw.animations[0].animators.bad = {
    name: "wing",
    type: "bone",
    keyframes: [
      { channel: "rotation", time: 0, data_points: [{ x: 1, y: 0, z: 0 }] },
    ],
  };
  const m = parseModel(raw);
  const b = m.bones[2];
  assert.equal(b.parent, "tail");
  assert.deepEqual(b.pivot, [-1, 1, 0]);
  assert.deepEqual(b.rotation, [0, -45, 0]);
  assert.match(m.warnings.join("\n"), /wing/);
  assert.equal(m.clips[0].animations.length, 3);
});

test("unsupported formats and expression keyframes cannot silently lose data", () => {
  const raw = draft();
  raw.meta.format_version = "4.10";
  assert.throws(() => parseModel(raw), /5\.0/);
  raw.meta.format_version = "5.0";
  const [animator] = Object.values(raw.animations[0].animators);
  animator.keyframes[0].data_points[0].x = "query.life_time";
  assert.throws(() => parseModel(raw), /number|numeric/i);
  raw.textures[0].source = "";
  assert.throws(() => parseModel(raw), /embedded PNG/i);
});

test("CLI exports a ready-to-extend model and native assets without touching the source or unrelated code", (t) => {
  const cwd = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "model export ")));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const root = join(cwd, "your_mods/river"),
    input = "your_mods/river/art/fin.bbmodel";
  fs.mkdirSync(join(root, "art"), { recursive: true });
  const source = JSON.stringify({ ...draft(), player_notes: "keep this" });
  fs.writeFileSync(join(cwd, input), source);
  function run(...args) {
    return spawnSync(
      process.execPath,
      [
        resolve(import.meta.dirname, "../tools/entity-model/export.ts"),
        input,
        "--id",
        "waters:fin",
        "--class",
        "example.client.FinModel",
        ...args,
      ],
      { cwd, encoding: "utf8" },
    );
  }
  const first = run();
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /waters:fin\/wave/);
  const java = join(root, "src/main/java/example/client/FinModel.java");
  const assets = join(root, "src/main/resources/assets/waters");
  const path = join(assets, "neoforge/animations/entity/fin/wave.json");
  const code = fs.readFileSync(java, "utf8");
  assert.match(
    code,
    /class FinModel<T extends Entity> extends HierarchicalModel<T>/,
  );
  assert.match(code, /createBodyLayer\(\)/);
  assert.match(code, /\.mirror\(true\)/);
  assert.match(code, /resetPose/);
  assert.deepEqual(
    fs.readFileSync(join(assets, "textures/entity/fin.png")),
    texture,
  );
  const clip = JSON.parse(fs.readFileSync(path, "utf8"));
  assert.deepEqual(Object.keys(clip).sort(), ["animations", "length", "loop"]);
  assert.equal(clip.animations[0].target, "minecraft:rotation");
  assert.equal(run().status, 0);
  fs.writeFileSync(path, "edited");
  fs.writeFileSync(join(root, "art", "notes"), "mine");
  const changed = run();
  assert.notEqual(changed.status, 0);
  assert.match(changed.stderr, /--replace/);
  assert.equal(fs.readFileSync(path, "utf8"), "edited");
  assert.equal(run("--replace").status, 0);
  assert.equal(fs.readFileSync(join(root, "art", "notes"), "utf8"), "mine");
  assert.equal(fs.readFileSync(join(cwd, input), "utf8"), source);
  assert.deepEqual(JSON.parse(fs.readFileSync(path, "utf8")), clip);
  const bad = JSON.parse(source);
  bad.animations[0].name = "../../elsewhere";
  fs.writeFileSync(join(cwd, input), JSON.stringify(bad));
  assert.notEqual(run("--replace").status, 0);
  assert.equal(
    fs.existsSync(join(assets, "neoforge/animations/elsewhere.json")),
    false,
  );
  // Omitting a clip leaves the existing file and any hand-written behavior alone.
  bad.animations = [];
  fs.writeFileSync(join(cwd, input), JSON.stringify(bad));
  const noClips = run("--replace");
  assert.equal(noClips.status, 0, noClips.stderr);
  assert.doesNotMatch(noClips.stdout, /Animation: waters:fin\/wave/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path, "utf8")), clip);
  fs.writeFileSync(java, "// player class");
  assert.notEqual(run("--replace").status, 0);
  assert.equal(fs.readFileSync(java, "utf8"), "// player class");
});

test("an authored root can animate independently of the baked root", () => {
  const raw = draft();
  raw.groups[0].name = "root";
  const model = parseModel(raw);
  assert.notEqual(model.bones[0].name, "root");
  assert.equal(model.bones[1].parent, model.bones[0].name);
  assert.equal(model.clips[0].animations[1].bone, model.bones[0].name);
  assert.match(model.warnings.join("\n"), /root/);
});
