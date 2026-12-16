import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import { verify, measurePixels } from "./verify.mjs";
import { fixtureRuns } from "../fixtures.mjs";
{
  const runs = process.env.PI_WORLD_RUNS || fixtureRuns(true);
  const json = (dir, file) =>
    JSON.parse(fs.readFileSync(path.join(dir, file + ".json"), "utf8"));
  const dirs = fs
    .readdirSync(runs)
    .sort()
    .reverse()
    .map((s) => path.join(runs, s))
    .filter((dir) => fs.existsSync(path.join(dir, "verdict.json")));
  function fixture(predicate) {
    const dir = dirs.find((d) => predicate(json(d, "verdict")));
    assert(
      dir,
      "Run the scenario and --skip-first-toggle before the offline tests",
    );
    return {
      dir,
      input: {
        block: "pi_lamp:waystation_lamp",
        recipe: "pi_lamp:waystation_lamp",
        light: 15,
        version: "1.0.0",
        ...json(dir, "scenario"),
      },
      ctx: json(dir, "process"),
      report: json(dir, "report"),
    };
  }
  const select = () =>
    fixture((v) => v.status === "PASS" && v.control === "normal");
  const pixels = process.env.PI_WORLD_RUNS
    ? await measurePixels(select().dir, process.env.PI_CHECK_JAVA || "java")
    : select().ctx.pixels;
  const positive = () => {
    const s = select();
    s.ctx.pixels = pixels;
    return s;
  };
  function run({ dir, input, ctx, report, alter }) {
    return verify(dir, input, ctx, (file, enc) => {
      const contents =
        path.basename(file) === "report.json"
          ? JSON.stringify(report)
          : fs.readFileSync(file, enc);
      return alter ? alter(path.basename(file), contents) : contents;
    });
  }
  test("verify screenshots against recorded pixels", () => {
    const v = run(positive());
    assert.equal(v.status, "PASS");
    assert.deepEqual(v.atLamp, [0, 15, 0, 15, 0, 15, 15]);
    assert.deepEqual(v.atAir, [0, 14, 0, 14, 0, 14, 14]);
  });
  test("missing right click times out even when Gradle returns zero", () => {
    const s = fixture(
      (v) => v.control === "skip-first-toggle" && v.reason === "TIMEOUT_02-on",
    );
    assert.equal(s.ctx.exit, 0);
    assert.equal(s.report.actions.at(-1).kind, "skipped");
    assert.equal(s.report.lastClient.lit, false);
    assert.deepEqual(s.report.lastClient, s.report.lastServer);
    assert.equal(run(s).status, "FAIL");
  });
  for (const [key, change] of Object.entries({
    CRAFT: (s) => delete s.report.craft,
    REOPEN: (s) => delete s.report.reopened,
    TEXTURE_STATE: (s) => delete s.report.frames[0].view,
    PANE: (s) => s.report.frames[2].sprites = s.report.frames[1].sprites,
    STALE_REPORT: (s) => (s.report.runId = "previous"),
    CLIENT_PROCESS_FAILED: (s) => (s.ctx.exit = 1),
    WORLD_NOT_ENTERED: (s) => (s.report.entered = false),
    JAR_CHANGED: (s) =>
      (s.alter = (f, b) => (f.endsWith(".jar") ? Buffer.from("bad") : b)),
    STAGES: (s) => s.report.frames.pop(),
    DESYNC: (s) => (s.report.frames[3].server.lit = true),
    LIGHT_VALUES: (s) => {
      for (const side of ["client", "server"])
        s.report.frames[2][side].adjacent = 0;
    },
    UNSTABLE: (s) => (s.report.frames[2].stableReads = 1),
    UNHANDLED_USE: (s) => (s.report.actions[1].consumed = false),
    HIT_POSITION: (s) => s.report.actions[0].block[1]++,
    ACTION_ORDER: (s) => (s.report.actions[1].atMs = 0),
    CAMERA_MOVED: (s) => s.report.frames[4].camera[0]++,
    SCREENSHOT_HASH: (s) =>
      (s.report.frames[2].pngSha256 = s.report.frames[1].pngSha256),
    ROOM_NOT_BRIGHTER: (s) =>
      (s.report.frames[4].roomMean = s.report.frames[3].roomMean),
    PNG_PIXELS: (s) => s.report.frames[2].lampMean++,
    SAVE_INCOMPLETE: (s) =>
      (s.alter = (f, b) =>
        f === "latest.log" ? b.replaceAll("All dimensions are saved", "") : b),
  })) {
    test("reject " + key, () => {
      const s = positive();
      change(s);
      assert.throws(() => run(s), new RegExp(key));
    });
  }
  test("both metals require the opposite negative control and one consumed set", () => {
    const s = positive();
    s.input.metal = s.input.metal === "minecraft:iron_ingot" ? "minecraft:copper_ingot" : "minecraft:iron_ingot";
    const c = s.report.craft;
    assert.throws(() => run(s), /CRAFT/);
    [c.positive, c.negative] = [c.negative, c.positive];
    assert.equal(run(s).status, "PASS");
    for (const [key, value] of Object.entries({
      mode: "creative", rejected: c.output, remaining: 1, output: s.input.block + "*2",
    })) {
      s.report.craft = {...c, [key]: value};
      assert.throws(() => run(s), /CRAFT/);
    }
  });
  test("light 10 requires adjacent 9 in both cycles", () => {
    const s = positive();
    s.input.light = 10;
    assert.throws(() => run(s), /LIGHT_VALUES/);
    for (const i of [2, 4, 6, 7])
      for (const side of ["client", "server"])
        Object.assign(s.report.frames[i][side], {
          emission: 10,
          source: 10,
          adjacent: 9,
        });
    assert.deepEqual(run(s).atAir, [0, 9, 0, 9, 0, 9, 9]);
  });
}
