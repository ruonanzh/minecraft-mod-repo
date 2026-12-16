import { decodePng } from "../../../.pi/lib/art-png.ts";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";

const paper = "minecraft:paper",
  feather = "minecraft:feather";
const stages = ["other", "stone", "offhand", "spectator", "use"];

export function checkFrames(frames, trigger, actor) {
  assert([paper, feather].includes(trigger), "TRIGGER");
  assert(typeof actor === "string" && actor.length, "ACTOR");
  assert.deepEqual(
    frames.map((f) => f.stage),
    stages,
    "STAGES",
  );
  const target = [8, 81, 8];
  for (const f of frames) {
    const off = f.stage === "offhand";
    const item =
      f.stage === "other" ? (trigger === paper ? feather : paper) : trigger;
    const hand = off ? "OFF_HAND" : "MAIN_HAND";
    const state = {
      block: f.stage === "stone" ? "minecraft:stone" : "minecraft:gold_block",
      main: off ? "minecraft:air" : item,
      off: off ? item : "minecraft:air",
      mainCount: off ? 0 : 3,
      offCount: off ? 3 : 0,
      spectator: f.stage === "spectator",
    };
    assert.deepEqual(f.target, target, "CROSSHAIR");
    assert.equal(f.hand, hand, "HAND");
    for (const side of ["clientBefore", "before", "after", "client"])
      assert.deepEqual(f[side], state, f.stage + " " + side);
    const accepted = f.stage === "use";
    assert.deepEqual(
      f.events,
      [{ actor, target, hand, state, accepted }],
      "SERVER_USE_" + f.stage,
    );
    assert.deepEqual(
      f.messages,
      accepted ? [{ recipient: actor, text: "Station (8, 81, 8)" }] : [],
      "CHAT_" + f.stage,
    );
    assert(Number.isFinite(f.waitMs) && f.waitMs >= 1600, "OBSERVATION_WINDOW");
  }
}

export function checkScreenshot(bytes) {
  const { width, height } = decodePng(bytes);
  assert(bytes.length > 1024 && width > 256 && height > 200, "PNG_SIZE");
}

export function verify(folder, input, context, io = fs.readFileSync) {
  const read = (f, enc = "utf8") => io(path.join(folder, f), enc);
  const digest = (data) =>
    crypto.createHash("sha256").update(data).digest("hex");
  const base = { ...context, status: "FAIL" };
  assert.equal(context.exit, 0, "CLIENT_PROCESS_FAILED");
  assert.equal(context.runId, input.runId);
  assert.equal(input.control, context.control, "CONTROL_MISMATCH");
  assert.equal(input.id, "station-coordinates");
  assert.equal(path.basename(folder), input.runId);
  assert.equal(input.sha256, context.sha256);
  const report = JSON.parse(read("report.json"));
  assert.equal(report.runId, input.runId, "STALE_REPORT");
  assert.equal(report.control, input.control);
  const log = read("logs/latest.log");
  assert(
    log.includes(
      "[Station check] " + input.runId + " " + report.status + " frames=",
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
  assert.equal(report.minecraft, "1.21.1");
  assert.equal(report.neoforge, "21.1.268");
  assert.equal(report.version, input.version);
  assert.equal(report.sha256, context.sha256);
  assert.equal(report.loadedFrom, path.join(folder, "mods", input.jar));
  assert.equal(report.world, "Station-" + input.runId.slice(-8));
  assert(
    read("saves/" + report.world + "/level.dat", null).length > 128,
    "SAVE_MISSING",
  );
  assert(log.includes("Stopping!"), "UNCLEAN_EXIT");
  const frames = report.frames;
  checkFrames(frames, input.trigger, report.actor);
  assert.deepEqual(
    report.events,
    frames.flatMap((f) => f.events),
    "UNEXPECTED_EVENT",
  );
  assert.deepEqual(
    report.messages,
    frames.flatMap((f) => f.messages),
    "UNEXPECTED_MESSAGE",
  );
  for (const f of frames) {
    assert.equal(f.png, f.stage + ".png");
    const bytes = read("evidence/" + f.png, null);
    assert.equal(digest(bytes), f.pngSha256, "PNG_CHANGED");
    checkScreenshot(bytes);
  }
  return {
    ...context,
    status: "PASS",
    world: report.world,
    trigger: input.trigger,
    uses: frames.length,
    shots: frames.length,
    hits: report.events.filter((e) => e.accepted).length,
    messages: report.messages.length,
    target: frames.at(-1).target,
  };
}
