import assert from "node:assert/strict";
import { mkdtemp, mkdir, realpath, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { boundModDirectory } from "../.pi/lib/bound-mod.ts";
import { runAsync, serialize } from "../.pi/lib/proc.ts";

const binding = (modPath) => ({ type: "custom", customType: "mod", data: { modPath } });

test("the latest binding resolves inside the current workspace", async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "mc repo-")));
  const parent = join(root, "your_mods");
  const mod = join(parent, "pi_lamp");
  await mkdir(mod, { recursive: true });
  t.after(async () => {
    await rmdir(mod);
    await rmdir(parent);
    await rmdir(root);
  });
  const rows = [binding("your_mods/old"), binding("your_mods/pi_lamp")];
  assert.deepEqual(await boundModDirectory(root, rows, "restricted"), { workspace: root, mod });
  await assert.rejects(boundModDirectory(root, [binding(".")], "restricted"), /INVALID_MOD_DIR/);
  await assert.rejects(boundModDirectory(root, [binding("your_mods/..")], "restricted"), /INVALID_MOD_DIR/);
  await assert.rejects(boundModDirectory(root, [], "restricted"), /NO_BOUND_MOD/);
  rows.push({ type: "custom", customType: "game-helper" });
  await assert.rejects(boundModDirectory(root, rows, "restricted"), /HELPER_READ_ONLY/);
});

test("a subprocess receives literal arguments and returns separate output streams", async () => {
  const value = "a path with spaces & punctuation";
  const result = await runAsync(process.execPath, [
    "-e", "process.stdout.write(process.argv[1]); process.stderr.write('notice')", value,
  ]);
  assert.deepEqual(result, { stdout: value, stderr: "notice" });
});

test("a failed subprocess retains diagnostics", async () => {
  await assert.rejects(runAsync(process.execPath, [
    "-e", "process.stdout.write('task'); process.stderr.write('failure'); process.exitCode=3",
  ]), { code: 3, stdout: "task", stderr: "failure" });
});

test("jobs sharing a key wait for a failed predecessor, independent jobs can run", async () => {
  const events = [];
  const gate = Promise.withResolvers();
  const first = serialize("lamp", async () => {
    events.push("started");
    await gate.promise;
    throw new Error("failed");
  });
  const next = serialize("lamp", async () => events.push("resumed"));
  await serialize("clock", async () => events.push("independent"));
  assert.deepEqual(events, ["started", "independent"]);
  const failure = assert.rejects(first, /failed/);
  gate.resolve();
  await Promise.all([failure, next]);
  assert.deepEqual(events, ["started", "independent", "resumed"]);
});
