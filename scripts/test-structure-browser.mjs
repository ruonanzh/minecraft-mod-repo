import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { subscribe, unsubscribe } from "node:diagnostics_channel";
import { setTimeout as delay } from "node:timers/promises";
import { capture, findBrowser } from "../.pi/lib/structure-preview.ts";
import { importTestExtension } from "./extension-test-stubs.mjs";
import { Structure } from "../vendor/structure/lodestone.mjs";
import { createPreviewBrowser } from "../.pi/lib/structure-browser.ts";

function observeBrowsers(t) {
  const workers = [];
  const observe = ({ process: child }) => {
    child.once("spawn", () => {
      if (child.spawnargs.includes("--remote-debugging-pipe"))
        workers.push(child);
    });
  };
  subscribe("child_process", observe);
  t.after(() => unsubscribe("child_process", observe));
  return workers;
}

function renderer(t, idleMs) {
  const browser = findBrowser();
  assert.ok(browser);
  const workers = observeBrowsers(t);
  const engine = createPreviewBrowser(idleMs);
  t.after(() => engine.close());
  return {
    workers,
    run: (expression, signal) => engine.evaluate(browser, expression, signal),
    close: () => engine.close(),
  };
}

const profile = (child) =>
  child.spawnargs.find((s) => s.startsWith("--user-data-dir=")).split("=")[1];

test("ending a reply releases its browser but keeps the session PNG", async (t) => {
  const workers = observeBrowsers(t);
  const handlers = {};
  const ctx = { sessionManager: {} };
  const ext = await importTestExtension("../.pi/extensions/preview-structure.ts");
  ext.default({
    registerTool() {},
    on: (name, callback) => { handlers[name] = callback; },
  });
  t.after(() => handlers.session_shutdown({}, ctx));
  const scene = new Structure([1, 1, 1]);
  scene.addBlock([0, 0, 0], "minecraft:stone");
  const data = Buffer.from(scene.writeNbt({ dataVersion: 3955 })).toString("base64");
  const render = () => capture(ctx, findBrowser(), data, {});
  assert.equal((await render()).reused, false);
  await handlers.agent_end?.({}, ctx);
  assert.equal(existsSync(profile(workers[0])), false);
  assert.equal((await render()).reused, true);
  assert.equal(workers.length, 1);
  await handlers.session_shutdown({}, ctx);
  assert.equal((await render()).reused, false);
  assert.equal(workers.length, 2);
});

test("parallel and sequential captures reuse one browser with isolated pages", async (t) => {
  const { run, workers, close } = renderer(t);
  const captures = await Promise.all(
    ["a", "b", "c"].map((name) =>
      run(
        `globalThis.tag = "${name}"; new Promise(resolve => setTimeout(() => resolve(tag), 60))`,
      ),
    ),
  );
  assert.deepEqual(captures, ["a", "b", "c"]);
  assert.equal(await run("typeof globalThis.tag"), "undefined");
  await assert.rejects(run("throw Error('bad view')"), /bad view/);
  const controller = new AbortController();
  const pending = run("new Promise(() => {})", controller.signal);
  setTimeout(() => controller.abort(), 75);
  await Promise.all([
    assert.rejects(pending, { name: "AbortError" }),
    run("'peer'").then((v) => assert.equal(v, "peer")),
  ]);
  assert.equal(workers.length, 1);
  assert.ok(existsSync(profile(workers[0])));
  const unfinished = assert.rejects(
    run("new Promise(() => {})"),
    /STRUCTURE_RENDER/,
  );
  await close();
  await unfinished;
  assert.equal(existsSync(profile(workers[0])), false);
});

test("idling releases the profile and a later capture recovers from a browser exit", async (t) => {
  const { workers, run } = renderer(t, 250);
  assert.equal(await run("'first'"), "first");
  const path = profile(workers[0]);
  for (let i = 0; i < 100 && existsSync(path); i++) await delay(50);
  assert.equal(existsSync(path), false);
  assert.equal(await run("'second'"), "second");
  assert.equal(workers.length, 2);
  const pending = run("new Promise(() => {})");
  workers[1].kill();
  await assert.rejects(pending, /STRUCTURE_RENDER: .*Retry/);
  assert.equal(await run("'third'"), "third");
  assert.equal(workers.length, 3);
});
