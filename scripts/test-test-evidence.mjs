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
test("A failed mixed run requires the same cases, server observations and client IDs", async (t) => {
  const { mod, build } = project(t);
  build();
  const preview = join(mod, ".preview");
  const id = "20261216T123456789Z-abcdef00";
  const run = join(preview, "test-runs", id);
  fs.mkdirSync(run, { recursive: true });
  const makeSource = (extra) =>
    fs.writeFileSync(
      join(preview, "ServerChecks.java"),
      'class ServerChecks { public static void shared(Probe p){p.check("first",1,1);' +
        extra +
        "} }",
    );
  makeSource('p.check("second",1,2);');
  fs.writeFileSync(join(preview, "Behavior.java"), "class Behavior {}");
  const plan = (args = []) =>
    testPlan(mod, "20261216T123456790Z-abcdef00", args);
  const both = ["--both", "--check", "shared", "--offline"];
  const request = await testPlan(mod, id, both);
  assert.deepEqual(request.server.checks, ["shared"]);
  assert.deepEqual(request.server.assertions, [
    "shared/first",
    "shared/second",
  ]);
  assert.deepEqual(request.client.scenario.checks, ["shared"]);
  fs.writeFileSync(join(run, "plan.json"), JSON.stringify(request));
  fs.writeFileSync(
    join(run, "verdict.json"),
    JSON.stringify({ status: "FAIL" }),
  );
  const server = await plan(),
    client = await plan(["--client", "--check", "shared"]);
  assert.equal(server.client, null);
  assert.equal(client.server, null);
  assert.throws(() => requireHistory(mod, server), /client\/shared/);
  assert.throws(() => requireHistory(mod, client), /server\/shared/);
  requireHistory(mod, await plan(both));
  makeSource("");
  const reduced = await plan(both);
  assert.throws(
    () => requireHistory(mod, reduced),
    /assertion\/shared\/second/,
  );
  await assert.rejects(verifiedRun(mod, request.sha256), /TEST_FAILED/);
  makeSource('p.check("second",2,2);');
  requireHistory(mod, await plan(both));
});
