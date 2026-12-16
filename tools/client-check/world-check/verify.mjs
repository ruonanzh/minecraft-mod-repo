import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import { runProcess } from "../../../.pi/lib/proc.ts";

// Re-read the saved PNGs in a separate JDK process after Minecraft closes.
export async function measurePixels(folder, java, signal) {
  const cli = path.join(
    import.meta.dirname,
    "src/main/java/dev/gameragent/checks/ShotMetrics.java",
  );
  const files = stages.map((stage) =>
    path.join(folder, "evidence", stage + ".png"),
  );
  const { stdout, code } = await runProcess(
    java,
    ["-Djava.awt.headless=true", cli, ...files],
    { cwd: folder, signal, timeoutMs: 30000 },
  );
  assert.equal(code, 0, "PNG_DECODE");
  return stdout
    .trim()
    .split(/\r?\n/)
    .map((row) => row.split(" ").map(Number));
}
const stages = [
  "00-empty",
  "01-placed-off",
  "02-on",
  "03-off",
  "04-on",
  "05-off",
  "06-save-on",
  "07-reopened-on",
];
export function verify(folder, input, context, io = fs.readFileSync) {
  const read = (f, enc = "utf8") => io(path.join(folder, f), enc);
  const digest = (data) =>
    crypto.createHash("sha256").update(data).digest("hex");
  const id = input.block;
  const base = { ...context, status: "FAIL" };
  assert.equal(context.exit, 0, "CLIENT_PROCESS_FAILED");
  assert.equal(context.runId, input.runId);
  assert.equal(input.control, context.control, "CONTROL_MISMATCH");
  assert.equal(input.id, "waystation-lamp");
  assert([10, 15].includes(input.light));
  assert.equal(path.basename(folder), input.runId);
  assert.equal(input.sha256, context.sha256);
  const report = JSON.parse(read("report.json"));
  assert.equal(report.runId, input.runId, "STALE_REPORT");
  assert.equal(report.control, input.control);
  const log = read("logs/latest.log");
  assert(
    log.includes(
      "[Lamp check] " + input.runId + " " + report.status + " frames=",
    ),
    "MISSING_LOG",
  );
  if (report.status !== "PASS")
    return {
      ...base,
      reason: report.reason || "PROBE_FAILED",
      phase: report.phase,
    };
  assert.equal(report.entered, true, "WORLD_NOT_ENTERED");
  assert(!/\/(FATAL|ERROR)\]/.test(log), "CLIENT_ERROR");
  assert(log.includes("All dimensions are saved"), "SAVE_INCOMPLETE");
  assert.equal(
    digest(read("mods/" + input.jar, null)),
    input.sha256,
    "JAR_CHANGED",
  );
  assert.deepEqual(report.lamp, [8, 81, 8], "WRONG_SITE");
  assert.deepEqual(report.sampleAir, [8, 81, 9], "WRONG_SAMPLE");
  assert.equal(report.recipeId, input.recipe, "RECIPE_ID");
  assert.equal(report.recipeLoaded, true, "RECIPE_NOT_LOADED");
  assert.equal(report.minecraft, "1.21.1");
  assert.equal(report.neoforge, "21.1.268");
  assert.equal(report.version, input.version);
  assert.equal(report.sha256, context.sha256);
  assert.equal(report.loadedFrom, path.join(folder, "mods", input.jar));
  assert.equal(report.world, "Lamp-" + input.runId.slice(-8));
  assert(
    read("saves/" + report.world + "/level.dat", null).length > 128,
    "SAVE_MISSING",
  );
  assert(log.includes("Stopping!"), "UNCLEAN_EXIT");
  assert.equal(report.reopened, report.world, "REOPEN");
  const copper = "minecraft:copper_ingot", iron = "minecraft:iron_ingot";
  assert([copper, iron].includes(input.metal), "CRAFT_METAL");
  const grid = (metal) => [
    "-", metal + "*1", "-",
    "minecraft:glass*1", "minecraft:torch*1", "minecraft:glass*1",
    "-", "minecraft:redstone*1", "-",
  ];
  assert.deepEqual(report.craft, {
    mode: "survival",
    recipe: input.recipe,
    positive: grid(input.metal),
    negative: grid(input.metal === copper ? iron : copper),
    rejected: "-",
    remaining: 0,
    output: id + "*1",
  }, "CRAFT");
  const frames = report.frames;
  assert.deepEqual(
    frames.map((f) => f.stage),
    stages,
    "STAGES",
  );
  for (const [i, f] of frames.entries()) {
    const on = i === 2 || i === 4 || i >= 6;
    assert.equal(f.view, !i ? "hand" : on ? "on" : "off", "TEXTURE_STATE");
    assert.deepEqual(
      f.sprites,
      ["band", "copper", "patina", on ? "honey" : "slate"]
        .sort()
        .map((name) => id.split(":")[0] + ":block/" + name),
      "PANE",
    );
    assert.deepEqual(f.client, f.server, "DESYNC");
    assert.deepEqual(
      f.client,
      {
        id: i === 0 ? "minecraft:air" : id,
        lit: on,
        emission: on ? input.light : 0,
        source: on ? input.light : 0,
        adjacent: on ? input.light - 1 : 0,
        sky: 0,
        adjacentSky: 0,
        air: true,
        held: i === 0 ? id : "minecraft:air",
      },
      "LIGHT_VALUES",
    );
    assert(
      f.stableReads >= 4 && f.stableMs >= (i === 0 ? 2600 : 1500),
      "UNSTABLE",
    );
    assert(
      f.camera.length === 5 && f.camera.every(Number.isFinite),
      "CAMERA_MISSING",
    );
    assert.deepEqual(f.size, frames[0].size, "RESIZED");
    assert.equal(f.png, f.stage + ".png");
    const png = read("evidence/" + f.png, null);
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(digest(png), f.pngSha256, "SCREENSHOT_HASH");
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], f.size);
    assert(f.magentaPixels < 200, "MISSING_TEXTURE");
    if (i > 0)
      assert(
        f.camera.every((v, j) => Math.abs(v - frames[1].camera[j]) < 0.015),
        "CAMERA_MOVED",
      );
  }
  const acts = report.actions;
  assert.equal(acts.length, 6, "ACTION_COUNT");
  for (const [i, a] of acts.entries()) {
    assert.equal(a.kind, i === 0 ? "place" : "right-click", "ACTION");
    assert.equal(a.consumed, true, "UNHANDLED_USE");
    assert.equal(a.result, "SUCCESS", "UNEXPECTED_RESULT");
    assert.deepEqual(
      a.block,
      i === 0 ? [8, 80, 8] : [8, 81, 8],
      "HIT_POSITION",
    );
    if (i === 0) assert.equal(a.face, "up");
    assert.equal(a.held, i === 0 ? id : "minecraft:air");
    assert(a.atMs >= frames[i].ms && a.atMs < frames[i + 1].ms, "ACTION_ORDER");
  }
  assert.equal(new Set(frames.slice(0, 3).map(f => f.pngSha256)).size, 3, "DUPLICATE_VIEW");
  for (const i of [2, 4, 6]) {
    for (const j of i === 6 ? [5] : [i - 1, i + 1]) {
      assert(frames[i].lampMean > frames[j].lampMean + 25, "LAMP_NOT_BRIGHTER");
      assert(frames[i].roomMean > frames[j].roomMean + 5, "ROOM_NOT_BRIGHTER");
    }
  }
  assert.equal(input.control, "normal", "FALSE_POSITIVE");
  assert.deepEqual(
    context.pixels,
    frames.map((f) => [f.lampMean, f.roomMean, f.magentaPixels]),
    "PNG_PIXELS",
  );
  return {
    ...context,
    status: "PASS",
    world: report.world,
    uses: acts.length,
    shots: frames.length,
    atLamp: frames.slice(1).map((f) => f.client.source),
    atAir: frames.slice(1).map((f) => f.client.adjacent),
    centerLuma: frames.slice(1).map((f) => f.lampMean),
    roomLuma: frames.slice(1).map((f) => f.roomMean),
  };
}
