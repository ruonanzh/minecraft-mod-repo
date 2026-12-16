import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import crypto from "node:crypto";

export function verify(folder, input, context, io = fs.readFileSync) {
  const read = (name) => io(path.join(folder, name), "utf8");
  assert.equal(context.exit, 0, "PROCESS_FAILED");
  assert.equal(context.control, input.control, "CONTROL_MISMATCH");
  assert.equal(context.sha256, input.sha256, "INPUT_HASH");
  assert.equal(input.runId, context.runId, "STALE_INPUT");
  assert.equal(path.basename(folder) === "client" ? path.basename(path.dirname(folder)) : path.basename(folder), input.runId, "STALE_FOLDER");
  const report = JSON.parse(read("report.json"));
  assert.equal(report.runId, input.runId, "STALE_REPORT");
  assert.equal(report.scenario, input.id, "WRONG_SCENARIO");
  const log = read("logs/latest.log");
  assert(
    log.includes("[Pi menu check] " + input.runId + " " + report.status),
    "NO_FRESH_RESULT",
  );
  assert(log.includes("Stopping!"), "UNCLEAN_EXIT");
  const base = {
    ...context,
    status: "FAIL",
    passed: report.passed,
    expected: report.expected,
  };
  if (report.status !== "PASS")
    return { ...base, reason: report.reason || "PROBE_FAILED" };
  assert(
    input.control === "normal" && context.control === "normal",
    "CONTROL_FALSE_PASS",
  );
  assert(
    input.steps.length > 0 &&
      report.expected === input.steps.length &&
      report.passed === report.expected,
    "INCOMPLETE",
  );
  const obs = report.observations;
  assert.deepEqual(
    obs.map((o) => o.step),
    input.steps,
    "STEP_SEQUENCE",
  );
  assert(
    obs.every((o) => o.pass === true),
    "STEP_FAILED",
  );
  assert.equal(obs[0].sha256, context.sha256, "JAR_HASH");
  assert.equal(
    obs[0].loadedFrom,
    path.join(folder, "mods", input.jar),
    "WRONG_SOURCE",
  );
  assert.equal(obs[0].loader, input.neoforge, "LOADER");
  assert.equal(obs[0].minecraft, input.minecraft, "MINECRAFT");
  assert.equal(obs[0].modVersion, input.version, "MOD_VERSION");
  assert.deepEqual(
    obs
      .filter((o) => o.step === "advance")
      .map((o) => o.deltaSeconds >= 1 && o.deltaSeconds <= 5),
    [true, true],
    "CLOCK_NOT_TICKING",
  );
  assert.equal(obs.filter((o) => o.accepted === true).length, 6, "CLICK_COUNT");
  assert.equal(
    obs.filter((o) => o.step === "mods" && o.screen === "ModListScreen").length,
    1,
    "MOD_LIST",
  );
  for (const o of obs.filter((o) => o.png && o.step !== "mods")) {
    assert.equal(o.screen, "TitleScreen");
    assert.equal(o.matches, 1);
    assert(o.colorPixels >= 6, "NO_VISIBLE_LABEL");
    assert.equal(
      o.color,
      o.step === "label" ? "yellow" : "aqua",
      "WRONG_COLOR",
    );
    if (o.step === "label") assert.equal(o.text, input.label);
    else assert(/^\d\d:\d\d:\d\d$/.test(o.text), "BAD_CLOCK");
  }
  const shots = obs.filter((o) => o.png);
  assert.equal(shots.length, 9, "SCREENSHOTS");
  assert.equal(
    new Set(shots.map((o) => o.png)).size,
    9,
    "DUPLICATE_SCREENSHOTS",
  );
  for (const o of shots) {
    assert(/^\d\d-[a-z-]+\.png$/.test(o.png));
    const data = io(path.join(folder, "evidence", o.png));
    assert(
      data.length > 1024 &&
        data.subarray(0, 8).toString("hex") === "89504e470d0a1a0a",
      "BAD_PNG",
    );
    assert.deepEqual(
      [data.readUInt32BE(16), data.readUInt32BE(20)],
      o.size,
      "BAD_DIMENSIONS",
    );
    assert.equal(
      crypto.createHash("sha256").update(data).digest("hex"),
      o.pngSha256,
      "PNG_HASH",
    );
  }
  const changes = log
    .split("[" + input.label + "] Clock ")
    .slice(1)
    .map((line) => line.trim().split(/\s/)[0]);
  assert.deepEqual(changes, ["ON", "OFF", "ON", "OFF"], "TOGGLE_COUNT");
  assert(!/\/(FATAL|ERROR)\]/.test(log), "CLIENT_ERROR");
  return { ...base, status: "PASS", changes, screenshots: shots.length };
}
