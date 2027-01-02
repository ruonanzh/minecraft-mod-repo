import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { verify as behavior } from "../tools/client-check/behavior/verify.mjs";
import { verify as lamp } from "../tools/client-check/world-check/verify.mjs";
import { archiveRound } from "../tools/client-check/round.ts";

const runId = "20270102T103505942Z-f241d8d1";
const world = "Check-f241d8d1";
const problem = [
  "[Render thread/WARN] [net.minecraft.client.gui.screens.worldselection.WorldOpenFlows/]: Failed to load datapacks, can't proceed with server load",
  "java.lang.IllegalStateException: Failed to load",
  "Caused by: io.netty.channel.ChannelException: failed to open a new selector",
  "Caused by: java.io.IOException: Unable to establish loopback connection",
  "Caused by: java.net.SocketException: Permission denied: connect",
].join("\r\n");

function failed({
  verify = behavior,
  log = problem,
  reason = "WORLD_OPEN_FAILED",
  archiveError,
  hidden = false,
} = {}) {
  const label = verify === lamp ? "[Lamp check]" : "[Behavior check]";
  const input = {
    id: verify === lamp ? "waystation-lamp" : "behavior",
    runId,
    control: "normal",
    light: 15,
    hidden,
  };
  const report = {
    runId,
    control: "normal",
    phase: "joining",
    status: "FAIL",
    reason,
    frames: [],
  };
  const text = [
    problem.replace("Permission denied: connect", "previous round"),
    label + " " + runId + " joining at 2000 ms",
    log,
    "[Render thread/ERROR] [Client check] Step failed: joining",
    "Caused by: java.lang.Exception: secondary error",
    label + " " + runId + " FAIL frames=0",
  ].join("\n");
  return verify(
    join(runId, "client"),
    input,
    { ...input, exit: 0, archiveError },
    (f) => (f.endsWith("report.json") ? JSON.stringify(report) : text),
  );
}

test("a failed world open reports the current cause even before hidden input starts", () => {
  for (const opts of [{}, { hidden: true }, { verify: lamp }]) {
    const result = failed(opts);
    assert.equal(result.status, "FAIL");
    assert.match(
      result.reason,
      /^WORLD_OPEN_FAILED.*Unable to establish loopback connection.*java.net.SocketException: Permission denied: connect/,
    );
    assert.doesNotMatch(result.reason, /previous round|secondary error/);
  }
});

test("a slow join or an unrelated warning cannot invent a connection failure", () => {
  assert.equal(
    failed({ log: "Loading world", reason: "TIMEOUT_joining" }).reason,
    "TIMEOUT_joining",
  );
  assert.equal(
    failed({ log: "[WARN] unrelated\nCaused by: old error" }).reason,
    "WORLD_OPEN_FAILED",
  );
  assert.equal(failed({ reason: "MOD_MISSING" }).reason, "MOD_MISSING");
  const log = problem.split("\r\n")[0] + "\njava.io.IOException: Invalid pack";
  assert.match(failed({ log }).reason, /WORLD_OPEN_FAILED.*Invalid pack/);
  const privateLog = problem.replace(
    "Permission denied: connect",
    "userName=private",
  );
  assert.equal(failed({ log: privateLog }).reason, "WORLD_OPEN_FAILED");
});

test("a locked world preserves the log and original error, and a successful round still needs its save", (t) => {
  const root = fs.mkdtempSync(join(tmpdir(), "mc-archive-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = join(root, "game"),
    folder = join(root, "client");
  fs.mkdirSync(join(game, "saves", world), { recursive: true });
  fs.mkdirSync(join(folder, "saves"), { recursive: true });
  const rename = fs.renameSync;
  const lock = t.mock.method(fs, "renameSync", (...args) => {
    if (args[0] === join(game, "saves", world))
      throw Object.assign(Error("locked"), { code: "EPERM" });
    return rename(...args);
  });
  const archiveError = archiveRound(game, folder, world, problem);
  assert.match(archiveError, /SAVE_ARCHIVE_FAILED: EPERM/);
  assert.equal(
    fs.readFileSync(join(folder, "logs/latest.log"), "utf8"),
    problem,
  );
  assert(fs.existsSync(join(game, "saves", world)));
  assert.match(
    failed({ archiveError }).reason,
    /^WORLD_OPEN_FAILED.*Permission denied: connect.*SAVE_ARCHIVE_FAILED: EPERM/s,
  );
  assert.match(
    failed({ archiveError, reason: "VALUE_MISMATCH" }).reason,
    /^VALUE_MISMATCH.*SAVE_ARCHIVE_FAILED/s,
  );
  const input = { id: "behavior", runId };
  const pass = { runId, status: "PASS", frames: [] };
  const result = behavior(
    join(runId, "client"),
    input,
    { runId, exit: 0, archiveError },
    (f) =>
      f.endsWith("report.json")
        ? JSON.stringify(pass)
        : "[Behavior check] " + runId + " PASS frames=0",
  );
  assert.equal(result.status, "FAIL");
  assert.match(result.reason, /^SAVE_ARCHIVE_FAILED: EPERM/);
  lock.mock.restore();
  const next = join(root, "next");
  fs.mkdirSync(join(next, "saves"), { recursive: true });
  assert.equal(archiveRound(game, next, world, "ok"), undefined);
  assert(fs.existsSync(join(next, "saves", world)));
});
