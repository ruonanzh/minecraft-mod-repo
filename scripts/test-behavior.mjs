import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import path from "node:path";
import { verify } from "../tools/client-check/behavior/verify.mjs";

test("behavior independently checks values and binds all requested checks to this run", () => {
  const hash = createHash("sha256").update("bytes").digest("hex");
  const input = {
    id: "behavior",
    mod: "probe",
    runId: "run-12345678",
    control: "normal",
    checks: ["before", "after"],
    worldPreset: "normal",
    seed: "-9223372036854775808",
    generateStructures: true,
    jar: "x.jar",
    version: "1",
    sha256: hash,
    behaviorSha256: hash,
  };
  const folder = path.resolve(input.runId);
  const report = {
    ...input,
    status: "PASS",
    minecraft: "1.21.1",
    neoforge: "21.1.268",
    loadedFrom: path.join(folder, "mods", input.jar),
    world: "Check-12345678",
    sessions: 1,
    frames: [],
    checks: input.checks.map((name, tick) => ({
      name,
      tick,
      session: 1,
      actual: tick,
      expected: tick,
    })),
  };
  let warning = "";
  const read = (f) =>
    f.endsWith("report.json")
      ? JSON.stringify(report)
      : f.endsWith(".log")
        ? warning +
          "\n[Behavior check] run-12345678 PASS frames=0 All dimensions are saved"
        : f.endsWith(".dat")
          ? Buffer.alloc(200)
          : Buffer.from("bytes");
  const run = () => verify(folder, input, { ...input, exit: 0 }, read);
  assert.equal(run().status, "PASS");
  const clientRun = "20261215T171532773Z-3a0a10fe";
  const original = report.loadedFrom;
  report.loadedFrom = path.resolve(
    folder,
    "../../",
    clientRun,
    "game/mods",
    input.jar,
  );
  const warm = () =>
    verify(folder, input, { ...input, exit: 0, clientRun }, read);
  assert.equal(warm().status, "PASS");
  for (const [key, other] of Object.entries({
    worldPreset: "flat",
    seed: "314159",
    generateStructures: false,
  })) {
    report[key] = other;
    assert.throws(warm, /EVIDENCE_CHANGED/);
    report[key] = input[key];
  }
  input.generateStructures = report.generateStructures = false;
  const control = warm();
  assert.equal(control.generateStructures, false);
  assert.equal(control.worldPreset, "normal");
  assert.equal(control.seed, "-9223372036854775808");
  report.loadedFrom = path.resolve(
    folder,
    "../../",
    input.runId,
    "game/mods",
    input.jar,
  );
  assert.throws(warm);
  report.loadedFrom = original;
  warning = "[Render thread/WARN] Unable to load model: otherprobe:item/foo";
  assert.equal(run().status, "PASS");
  for (const problem of [
    "Unable to load model: probe:item/foo",
    "Missing textures in model probe:block/foo",
    "Failed to load texture: probe:textures/item/foo.png",
  ]) {
    warning = "[Render thread/WARN] " + problem;
    assert.throws(run, /RESOURCE_WARNING/);
  }
  warning = "";
  report.checks[0].actual = JSON.rawJSON("9007199254740993");
  report.checks[0].expected = JSON.rawJSON("9007199254740992");
  assert.throws(run, /UNSAFE_NUMBER/);
  report.checks[0].actual = "9007199254740993";
  report.checks[0].expected = "9007199254740992";
  assert.throws(run, /VALUE_MISMATCH/);
  report.checks[0].expected = report.checks[0].actual;
  assert.equal(run().status, "PASS");
  report.behaviorSha256 = "stale";
  assert.throws(run);
  report.behaviorSha256 = hash;
  report.checks[1].session = 2;
  assert.throws(run);
  report.checks[1].session = 1;
  report.checks[1].actual = 4;
  assert.throws(run, /VALUE_MISMATCH/);
  report.checks.pop();
  assert.throws(run, /CHECKS_MISMATCH/);
  report.checks = [];
  assert.throws(run, /CHECKS_MISMATCH/);
});
