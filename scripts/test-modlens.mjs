import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { registerHooks } from "node:module";
import { createHash } from "node:crypto";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { layout } from "../.pi/lib/runtime-java.ts";
import { modLensMissing, prepareModLens } from "../.pi/lib/modlens.ts";
import { readRuntimeTargets } from "../.pi/lib/runtime-pins.ts";
import { withModLens, transport } from "../tools/client-check/modlens.mjs";
import { verify } from "../tools/client-check/behavior/verify.mjs";

function temp(t) {
  const root = fs.mkdtempSync(join(tmpdir(), "mc-client-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  return root;
}

test("offline gaps and pre-cancel leave the cache untouched", async t => {
  const root = temp(t);
  const { modLens, zod } = readRuntimeTargets();
  assert.deepEqual(modLensMissing(root), [
    `modlens-mcp-${modLens}.tgz`,
    `zod-${zod}.tgz`,
  ]);
  await assert.rejects(prepareModLens(root, AbortSignal.abort()), /abort/i);
  await assert.rejects(withModLens({ buildRoot: root }, root, root, true,
    new AbortController().signal, assert.fail), /MODLENS_MISSING.*modlens-mcp.*zod/);
  assert.deepEqual(fs.readdirSync(root), []);
});

test("client setup reports individual package sources, including partial failures", async t => {
  const root = temp(t);
  const bootstrap = join(root, "bootstrap");
  fs.mkdirSync(bootstrap);
  const child = new URL("../.pi/lib/modlens.ts?report", import.meta.url);
  const pin = name => ({
    name, size: 2, sha256: createHash("sha256").update("ok").digest("hex"),
    url: "https://registry.npmjs.org/" + name,
  });
  const artifacts = { modlens: pin("modlens.tgz"), zod: pin("zod.tgz") };
  const stub = body => ({ shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(body) });
  const hook = registerHooks({
    resolve(specifier, ctx, next) {
      if (ctx.parentURL === child.href) {
        if (specifier === "./runtime-pins.ts") return stub(`
          export const loadRuntimeLock = () => (${JSON.stringify({ artifacts })});
          export const readRuntimeTargets = () => ({modLens: "1", zod: "2"});
        `);
        if (specifier === "node:child_process") return stub(`
          import { promisify } from "node:util";
          export function execFile() {}
          execFile[promisify.custom] = async () => {
            throw Object.assign(Error("child"), {
              stdout: "MODLENS_SOURCE modlens.tgz download\\n",
              stderr: "MODLENS_DOWNLOAD zod.tgz RUNTIME_DOWNLOAD_NETWORK",
            });
          };
        `);
      }
      return next(specifier, ctx);
    }
  });
  t.after(() => hook.deregister());
  const variant = await import(child);
  const events = [];
  const report = {record: (...args) => events.push(args)};
  await assert.rejects(variant.prepareModLens(root, undefined, report), /RUNTIME_DOWNLOAD_NETWORK/);
  assert.deepEqual(events, [["ModLens 1", "download"]]);
  events.length = 0;
  for (const {name} of Object.values(artifacts)) fs.writeFileSync(join(bootstrap, name), "ok");
  await variant.prepareModLens(root, undefined, report);
  assert.deepEqual(events, [["ModLens 1", "cache"], ["Zod 2", "cache"]]);
});

test("missing runtime cannot negotiate a hidden session", async t => {
  const rpc = transport(temp(t));
  try {
    await assert.rejects(rpc.init(), /MODLENS_DISCONNECTED/);
  } finally {
    await rpc.close();
  }
});

test("the private stdio endpoint reports the pinned ModLens version", async (t) => {
  const root = temp(t);
  fs.mkdirSync(join(root, "runtime/dist/tools"), { recursive: true });
  fs.writeFileSync(
    join(root, "runtime/dist/tools/runtime.js"),
    "exports.runtimeAction = async () => {}; exports.runtimeHub = { close() {} };",
  );
  const entry = fileURLToPath(
    new URL("../tools/client-check/runtime-stdio.mjs", import.meta.url),
  );
  const child = spawn(process.execPath, [entry], {
    cwd: root,
    stdio: ["pipe", "pipe", "inherit"],
    windowsHide: true,
  });
  const closed = once(child, "close");
  const timer = setTimeout(() => child.kill(), 5000);
  const lines = createInterface({ input: child.stdout });
  try {
    child.stdin.write('{"jsonrpc":"2.0","id":1,"method":"initialize"}\n');
    const { value } = await lines[Symbol.asyncIterator]().next();
    assert.deepEqual(JSON.parse(value).result.serverInfo, {
      name: "modlens-runtime",
      version: readRuntimeTargets().modLens,
    });
  } finally {
    child.stdin.end();
    lines.close();
    await closed;
    clearTimeout(timer);
  }
});

test("a successful process and tool receipt cannot replace observed input", () => {
  const input = { id: "behavior", hidden: true, runId: "run-12345678" };
  const report = { ...input, inputs: [] };
  const run = () => verify(join(input.runId, "client"), input, { ...input, exit: 0 }, f =>
    f.endsWith("report.json") ? JSON.stringify(report) : "holdUse(300);");
  assert.throws(run, /NO_INPUT_OBSERVED/);
  report.inputs.push({
    commandId: "81fca254-64f1-446e-a20b-e61654997b3e",
    holdMs: 300, pressed: false, released: true,
  });
  assert.throws(run, /INPUT_NOT_OBSERVED/);
  Object.assign(report.inputs[0], { pressed: true, released: false });
  assert.throws(run, /INPUT_NOT_OBSERVED/);
  report.hidden = false;
  assert.throws(run, /NO_HIDDEN_SESSION/);
});

test("cached MCP setup creates a private Gradle init script and rejects no session", async t => {
  const paths = layout();
  if (modLensMissing(paths.buildRoot).length || !fs.existsSync(paths.mdk))
    return t.skip("Client archives and MDK not cached");
  const project = temp(t);
  const controller = new AbortController();
  await assert.rejects(withModLens(paths, project, temp(t), true, controller.signal, async () => {
    assert(fs.existsSync(join(project, ".modlens/runtime/init.gradle")));
    return { code: 0 };
  }), /MODLENS_NO_SESSION/);
  await assert.rejects(withModLens(paths, temp(t), temp(t), true, controller.signal, async () => {
    controller.abort();
    return { code: 0 };
  }), /abort/i);
});
