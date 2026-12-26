import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { join } from "node:path";
import { project } from "./mod-artifact-fixture.mjs";
import {
  testPlan,
  requireHistory,
  verifiedRun,
} from "../.pi/lib/test-evidence.ts";

test("Migrate mixed and server plans by assertion, keep duplicate names distinct and never authorize an old verdict", async (t) => {
  const { mod, build } = project(t);
  build();
  const preview = join(mod, ".preview"),
    id = "20261216T123456789Z-abcdef00";
  const dir = join(preview, "test-runs", id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(join(preview, "ServerChecks.java"), "old test preserved");
  fs.writeFileSync(join(preview, "Behavior.java"), "class Behavior {}");
  const plan = (...checks) =>
    testPlan(mod, "20261216T123456790Z-abcdef00", [
      "--offline",
      ...checks.flatMap((x) => ["--check", x]),
    ]);
  await assert.rejects(plan(), /MISSING_CHECK/);
  await assert.rejects(
    testPlan(mod, id, ["--both", "--check", "first"]),
    /Behavior.java/,
  );
  const current = await plan("shared");
  assert.equal(current.client.scenario.id, "behavior");
  assert(!("server" in current));
  const legacy = {
    sha256: current.sha256,
    args: ["--both"],
    runId: id,
    server: {
      checks: ["shared"],
      assertions: ["shared/first", "shared/second"],
    },
    client: current.client,
  };
  const save = () =>
    fs.writeFileSync(join(dir, "plan.json"), JSON.stringify(legacy));
  save();
  fs.writeFileSync(
    join(dir, "verdict.json"),
    JSON.stringify({ status: "PASS" }),
  );
  await assert.rejects(verifiedRun(mod, current.sha256), /STALE_TEST_PLAN/);
  assert.throws(() => requireHistory(mod, current), /first.*second/);
  requireHistory(mod, await plan("shared", "first", "second"));
  legacy.client = null;
  legacy.server = { checks: ["a", "b"], assertions: ["a/drop", "b/drop"] };
  save();
  assert.throws(() => requireHistory(mod, current), /a.drop.*b.drop/);
  requireHistory(mod, await plan("server.a.drop", "server.b.drop"));
  legacy.server = { checks: ["a", "b"] };
  save();
  assert.throws(() => requireHistory(mod, current), /a.*b/);
  requireHistory(mod, await plan("a", "b"));
  assert.equal(
    fs.readFileSync(join(preview, "ServerChecks.java"), "utf8"),
    "old test preserved",
  );
});
