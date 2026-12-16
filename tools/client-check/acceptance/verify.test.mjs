import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { verify } from "./verify.mjs";

import { fixtureRuns } from "../fixtures.mjs";
const root = process.env.PI_MENU_RUNS || fixtureRuns(false);
{
  const load = (dir, name) =>
    JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
  const runs = fs
    .readdirSync(root)
    .filter((s) => fs.existsSync(path.join(root, s, "verdict.json")))
    .sort()
    .reverse()
    .map((s) => path.join(root, s));
  const dir = runs.find((s) => load(s, "verdict.json").status === "PASS");
  assert(dir, "Need a successful local run");
  const scenario = load(dir, "scenario.json"),
    proc = load(dir, "process.json");
  const check = (mutate, operation = (p, b) => b) => {
    const report = load(dir, "report.json");
    mutate(report);
    return verify(dir, scenario, proc, (p, enc) =>
      p.endsWith("report.json")
        ? JSON.stringify(report)
        : operation(p, fs.readFileSync(p, enc)),
    );
  };
  test("fresh run with full evidence", () =>
    assert.equal(verify(dir, scenario, proc).status, "PASS"));
  test("stale report", () =>
    assert.throws(() => check((r) => (r.runId = "old")), /STALE_REPORT/));
  test("zero completed steps", () =>
    assert.throws(() => check((r) => (r.passed = 0)), /INCOMPLETE/));
  test("unexpected JAR", () =>
    assert.throws(
      () => check((r) => (r.observations[0].sha256 = "wrong")),
      /JAR_HASH/,
    ));
  test("unchecked click", () =>
    assert.throws(
      () => check((r) => (r.observations[2].accepted = false)),
      /CLICK_COUNT/,
    ));
  test("clock did not move", () =>
    assert.throws(
      () => check((r) => (r.observations[4].deltaSeconds = 0)),
      /CLOCK_NOT_TICKING/,
    ));
  test("invisible text", () =>
    assert.throws(
      () => check((r) => (r.observations[1].colorPixels = 0)),
      /NO_VISIBLE_LABEL/,
    ));
  test("truncated screenshot", () =>
    assert.throws(
      () =>
        check(
          () => {},
          (p, b) => (p.endsWith(".png") ? b.subarray(0, 64) : b),
        ),
      /BAD_PNG/,
    ));
  test("screenshot with another digest", () =>
    assert.throws(
      () =>
        check(
          () => {},
          (p, b) => {
            if (p.endsWith(".png")) b[100] ^= 1;
            return b;
          },
        ),
      /PNG_HASH/,
    ));
  test("stale game log", () =>
    assert.throws(
      () =>
        check(
          () => {},
          (p, b) => (p.endsWith(".log") ? "previous output" : b),
        ),
      /NO_FRESH_RESULT/,
    ));
  test("process failure overrides pass", () =>
    assert.throws(
      () => verify(dir, scenario, { ...proc, exit: 1 }),
      /PROCESS_FAILED/,
    ));
}
