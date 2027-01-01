import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { parseModel } from "../tools/entity-model/bbmodel.ts";
import { renderMotion, samplePose } from "../.pi/lib/entity-motion.ts";
import { decodePng } from "../.pi/lib/png.ts";

const art = resolve(import.meta.dirname, "../reference/pond_duck/art");
const read = (file) => parseModel(JSON.parse(fs.readFileSync(file, "utf8")));

test("the pond duck spawn egg has its own item model and localized names", () => {
  const assets = resolve(art, "../src/main/resources/assets/pond_duck");
  const resource = (name) =>
    JSON.parse(fs.readFileSync(join(assets, name + ".json"), "utf8"));
  const egg = "duck_spawn_egg";
  assert.equal(
    resource("models/item/" + egg).parent,
    "minecraft:item/template_spawn_egg",
  );
  for (const locale of ["en_us", "zh_cn"]) {
    const names = resource("lang/" + locale);
    assert.ok(names["entity.pond_duck.duck"]?.trim());
    assert.ok(names["item.pond_duck." + egg]?.trim());
  }
});

test("the pond duck recipe reproduces the editable rig, painted skin and previews", (t) => {
  const dir = fs.mkdtempSync(join(tmpdir(), "pond duck "));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "draft.bbmodel");
  execFileSync(process.execPath, [join(art, "build.mjs"), file]);
  const model = read(file);
  assert.deepEqual(model, read(join(art, "duck.bbmodel")));
  assert.deepEqual(model.warnings, []);
  for (const [name, options] of [
    ["rest", { view: "perspective" }],
    ["walk", { animation: "walk", frames: 4 }],
  ]) {
    const actual = renderMotion(model, options);
    assert.deepEqual(
      decodePng(actual.png),
      decodePng(fs.readFileSync(join(art, name + ".png"))),
    );
  }
});

test("the pose example measures the duck through a full motion and can compare drafts", () => {
  const file = join(art, "duck.bbmodel");
  const run = (...args) =>
    JSON.parse(
      execFileSync(process.execPath, [join(art, "measure.mjs"), ...args], {
        encoding: "utf8",
      }),
    );
  const rows = run(file, "walk", "left_leg");
  assert.equal(rows[0].time, 0);
  assert.ok(rows.some((r) => r.groundHeight > 0));
  const paired = run(file, "walk", "left_leg", file);
  assert.ok(paired.every((r) => r.previous === r.groundHeight));
});

test("the duck plants its feet, takes alternate steps and returns from a head dip", () => {
  const model = read(join(art, "duck.bbmodel"));
  const clip = (name) => model.clips.find((c) => c.name === name);
  const rest = samplePose(model);
  const vertices = (pose, part) =>
    pose
      .filter(([name]) => name.endsWith("/" + part))
      .flatMap(([, , vs]) => vs);
  const sole = (pose, part) =>
    Math.max(...vertices(pose, part).map((v) => v[1]));
  const walk = clip("walk");
  for (const c of [walk, clip("idle")]) {
    assert.equal(c.loop, true);
    assert.deepEqual(samplePose(model, c, 0), samplePose(model, c, c.length));
    assert.notDeepEqual(
      samplePose(model, c, 0),
      samplePose(model, c, c.length / 4),
    );
  }
  for (const leg of ["left_leg", "right_leg"]) {
    assert.equal(sole(rest, leg), 24);
    const steps = [0, 0.25, 0.5, 0.75].map((t) =>
      sole(samplePose(model, walk, t * walk.length), leg),
    );
    assert.ok(Math.min(...steps) < 23.5 && Math.max(...steps) <= 24.01);
  }
  const left = samplePose(model, walk, walk.length / 4);
  const right = samplePose(model, walk, (3 * walk.length) / 4);
  assert.ok(
    (sole(left, "left_leg") - sole(left, "right_leg")) *
      (sole(right, "left_leg") - sole(right, "right_leg")) <
      0,
  );
  const dip = clip("dip");
  assert.equal(dip.loop, false);
  assert.notDeepEqual(
    vertices(samplePose(model, dip, dip.length / 2), "head"),
    vertices(rest, "head"),
  );
  assert.deepEqual(samplePose(model, dip, dip.length), rest);
});
