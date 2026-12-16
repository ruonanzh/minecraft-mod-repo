import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  serverChecks,
  serverAssertions,
  verifyServerCheck,
} from "../tools/game-test/run.ts";

const source =
  'public static void first(Probe p){ if(true){p.check("count", 3, 3);} p.check("bucket",1,1); }';
test("GameTest requires explicit case and assertion IDs", () => {
  assert.deepEqual(serverChecks("/* " + source + " */ " + source), ["first"]);
  assert.deepEqual(serverAssertions(source), ["first/count", "first/bucket"]);
  for (const input of [
    "",
    "// " + source,
    source + source,
    source.replace("first", "Upper"),
    source.replace('"count"', "key"),
    source.replace("bucket", "count"),
    "public static void empty(Probe p){}",
  ])
    assert.throws(() => serverChecks(input), /INVALID_SERVER/);
});

test("GameTest rejects incomplete reports, failed assertions and stale or mismatched runs", (t) => {
  const root = fs.mkdtempSync(join(tmpdir(), "mc-gt-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const folder = join(root, ".preview", "server");
  fs.mkdirSync(folder, { recursive: true });
  const artifact = {
    jar: join(root, "example.jar"),
    modId: "example",
    version: "1.0",
    jarSha256: "a".repeat(64),
  };
  const opts = { root, folder, artifact, checks: ["first"], runId: "fresh" };
  const write = (name, data) =>
    fs.writeFileSync(
      join(folder, name),
      typeof data === "string" ? data : JSON.stringify(data),
    );
  const verify = () => verifyServerCheck(opts);
  write("../ServerChecks.java", source);
  write("ServerChecks.java", source);
  write("process.json", { code: 0, jar: artifact.jar });
  write("gradle.log", "BUILD SUCCESSFUL");
  const log =
    "GameTestServer/]: === 1 GAME TESTS COMPLETE IN 8 ms\nGameTestServer/]: All 1 required tests passed";
  write("latest.log", log);
  const report = {
    ...artifact,
    runId: "fresh",
    test: "first",
    headless: true,
    server: "net.minecraft.gametest.framework.GameTestServer",
    observations: ["count", "bucket"].map((name) => ({
      name,
      pass: true,
      actual: "1",
      expected: "1",
    })),
  };
  const record = (data) => write("case-first.json", data);
  assert.throws(verify);
  record(report);
  assert.equal(verify().status, "PASS");
  for (const patch of [
    { test: "other" },
    { jarSha256: "wrong" },
    { headless: false },
    { server: "DedicatedServer" },
    { runId: "old" },
    { observations: [] },
    { observations: report.observations.slice(1) },
    {
      observations: report.observations.map((row) => ({ ...row, actual: "0" })),
    },
  ]) {
    record({ ...report, ...patch });
    assert.throws(verify);
  }
  record(report);
  write("latest.log", log.replaceAll("1", "0"));
  assert.throws(verify);
  write("latest.log", log);
  write("process.json", { code: 1, jar: artifact.jar });
  assert.throws(verify);
});
