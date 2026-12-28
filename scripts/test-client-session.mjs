import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { serve, submit } from "../tools/client-check/session.mjs";

test("a local client handles separate commands, rejects a changed build and retires on idle", async (t) => {
  const root = fs.mkdtempSync(join(tmpdir(), "mc-session-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const index = join(root, "client");
  let calls = 0;
  const server = await serve(
    index,
    "first",
    async (id) => ({ id, calls: ++calls }),
    500,
  );
  t.after(() => server.close());
  const a = "20261215T171532773Z-3a0a10fe",
    b = "20261215T171532773Z-3a0a10ff";
  assert.deepEqual(await submit(index, "first", a), { id: a, calls: 1 });
  assert.deepEqual(await submit(index, "first", b), { id: b, calls: 2 });
  await assert.rejects(submit(index, "first", "../foreign"));
  const closed = once(server, "close");
  assert.equal(await submit(index, "changed", b), undefined);
  await closed;
  assert.equal(calls, 2);
  assert.equal(await submit(index, "changed", a), undefined);
  const next = await serve(index, "changed", async () => ({ ok: true }), 80);
  await once(next, "close");
  assert.equal(await submit(index, "changed", a), undefined);
});

test("a behavior compile error keeps the session available for a corrected script", async (t) => {
  const root = fs.mkdtempSync(join(tmpdir(), "mc-retry-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const index = join(root, "client");
  const first = "20261215T171532773Z-3a0a10fe";
  const retry = "20261215T171532773Z-3a0a10ff";
  const server = await serve(index, "same-build", async (id) => {
    if (id === first) throw Error("BEHAVIOR_COMPILE_FAILED: bad Java");
    return { id };
  });
  t.after(() => server.close());
  await assert.rejects(
    submit(index, "same-build", first),
    /BEHAVIOR_COMPILE_FAILED/,
  );
  assert.deepEqual(await submit(index, "same-build", retry), { id: retry });
});

test("abandoning an active command cancels its game", async (t) => {
  const root = fs.mkdtempSync(join(tmpdir(), "mc-cancel-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const index = join(root, "client");
  const ctrl = new AbortController();
  const server = await serve(
    index,
    "k",
    async (id, signal) => {
      ctrl.abort();
      await sleep(5000, null, { signal });
    },
    1000,
  );
  const closed = once(server, "close");
  await assert.rejects(
    submit(index, "k", "20261215T171532773Z-3a0a10fe", ctrl.signal),
    { name: "AbortError" },
  );
  await closed;
});
