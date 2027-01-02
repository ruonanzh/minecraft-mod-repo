import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { readRuntimeTargets } from "../../../.pi/lib/runtime-pins.ts";
import { failureReason } from "../round.ts";

export function verify(folder, input, context, io = fs.readFileSync) {
  const read = (file, enc = "utf8") => io(path.join(folder, file), enc);
  const hash = (data) => createHash("sha256").update(data).digest("hex");
  assert.equal(context.exit, 0, "CLIENT_PROCESS_FAILED");
  assert.equal(input.id, "behavior");
  assert.equal(path.basename(folder) === "client" ? path.basename(path.dirname(folder)) : path.basename(folder), input.runId);
  const report = JSON.parse(read("report.json"));
  for (const key of ["control", "runId", "sha256"])
    assert.equal(context[key], input[key]);
  assert.equal(report.runId, input.runId, "STALE_REPORT");
  if (input.hidden && report.status !== "FAIL") {
    assert.equal(report.hidden, true, "NO_HIDDEN_SESSION");
    assert(Array.isArray(report.inputs), "NO_INPUT_RECORD");
    const commands = new Set();
    for (const row of report.inputs) {
      assert.match(row.commandId, /^[a-f0-9-]{36}$/);
      assert(!commands.has(row.commandId), "DUPLICATE_INPUT");
      commands.add(row.commandId);
      assert(Number.isInteger(row.holdMs) && row.holdMs > 0 && row.holdMs <= 10000);
      assert(row.pressed === true && row.released === true, "INPUT_NOT_OBSERVED");
    }
    if (/\bholdUse\s*\(/.test(read("Behavior.java")))
      assert(commands.size, "NO_INPUT_OBSERVED");
  }
  const log = read("logs/latest.log");
  assert(
    log.includes(
      "[Behavior check] " +
        input.runId +
        " " +
        report.status +
        " frames=" +
        report.frames.length,
    ),
    "MISSING_LOG",
  );
  if (report.status !== "PASS" || context.archiveError)
    return {
      ...context,
      status: "FAIL",
      reason: [
        report.status !== "PASS" && failureReason(report, log),
        context.archiveError,
      ].filter(Boolean).join("\n"),
    };
  assert(!/\/(FATAL|ERROR)\]/.test(log), "CLIENT_ERROR");
  // A missing texture warning can list the affected sprites on continuation lines.
  for (const entry of log.split(/\r?\n(?=\[)/)) {
    if (
      !/\/WARN\]/.test(entry) ||
      !/model|texture|sprite|blockstate/i.test(entry) ||
      !/missing|unable|failed|cannot|couldn.t|not found|does not exist|fileNotFound/i.test(
        entry,
      )
    )
      continue;
    const affected = [
      ...entry.matchAll(/(?:^|[^a-z0-9_.-])([a-z0-9_.-]+):[a-z0-9_./-]+/g),
    ];
    assert(
      !affected.some((match) => match[1] === input.mod),
      "RESOURCE_WARNING " + entry.slice(0, 200),
    );
  }
  assert(log.includes("All dimensions are saved"), "SAVE_INCOMPLETE");
  for (const key of ["control", "sha256", "behaviorSha256", "version"])
    assert.equal(report[key], input[key]);
  assert.equal(
    hash(read("Behavior.java", null)),
    input.behaviorSha256,
    "SOURCE_CHANGED",
  );
  assert.equal(
    hash(read("mods/" + input.jar, null)),
    input.sha256,
    "JAR_CHANGED",
  );
  let game = folder;
  if (context.clientRun !== undefined) {
    assert.match(context.clientRun, /^\d{8}T\d{9}Z-[a-f0-9]{8}$/);
    game = path.resolve(folder, "../..", context.clientRun, "game");
  }
  assert.equal(report.loadedFrom, path.join(game, "mods", input.jar));
  const { minecraft, neoforge } = readRuntimeTargets();
  assert.equal(report.minecraft, minecraft);
  assert.equal(report.neoforge, neoforge);
  assert.equal(report.world, "Check-" + input.runId.slice(-8));
  for (const key of ["worldPreset", "seed", "generateStructures"])
    assert.equal(report[key], input[key], "EVIDENCE_CHANGED");
  assert(
    read("saves/" + report.world + "/level.dat", null).length > 128,
    "SAVE_MISSING",
  );
  assert(Number.isSafeInteger(report.sessions) && report.sessions > 0);
  assert(
    Array.isArray(input.checks) &&
      input.checks.length > 0 &&
      new Set(input.checks).size === input.checks.length,
    "NO_CHECKS",
  );
  assert.deepEqual(
    report.checks.map((c) => c.name).sort(),
    [...input.checks].sort(),
    "CHECKS_MISMATCH",
  );
  let session = 1,
    tick = 0;
  for (const c of report.checks) {
    assert(
      Number.isSafeInteger(c.session) &&
        c.session >= session &&
        c.session <= report.sessions,
    );
    assert(Number.isSafeInteger(c.tick) && c.tick >= tick);
    session = c.session;
    tick = c.tick;
    assert(["number", "string", "boolean"].includes(typeof c.actual));
    for (const value of [c.actual, c.expected]) {
      if (typeof value === "number")
        assert(
          Number.isFinite(value) &&
            (!Number.isInteger(value) || Number.isSafeInteger(value)),
          "UNSAFE_NUMBER " + c.name + " Use strings for exact values.",
        );
    }
    assert.equal(c.actual, c.expected, "VALUE_MISMATCH " + c.name);
  }
  const seen = new Set();
  for (const frame of report.frames) {
    assert(
      /^[a-zA-Z0-9_-]+\.png$/.test(frame.png) && !seen.has(frame.png),
      "UNSAFE_FRAME",
    );
    seen.add(frame.png);
    const data = read("evidence/" + frame.png, null);
    assert.equal(hash(data), frame.pngSha256);
    assert.equal(data.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert(data.readUInt32BE(16) > 0 && data.readUInt32BE(20) > 0);
  }
  return {
    ...context,
    status: "PASS",
    worldPreset: report.worldPreset,
    seed: report.seed,
    generateStructures: report.generateStructures,
    sessions: report.sessions,
    checks: report.checks,
    frames: report.frames.map((f) => f.png),
  };
}
