import assert from "node:assert/strict";
import { ChildProcess } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { javap } from "../.pi/lib/inspect-javap.ts";
import { probeTools } from "../.pi/lib/runtime-java.ts";

test("inspection reuses successful version probes only for unchanged tools", async (t) => {
  const javaHome = fs.mkdtempSync(join(tmpdir(), "mc-version-"));
  t.after(() => fs.rmSync(javaHome, { recursive: true, force: true }));
  const tools = { javaHome };
  for (const name of ["java", "javac", "jar", "javap"]) {
    tools[name] = join(javaHome, name);
    fs.writeFileSync(tools[name], "java");
  }
  const { spawn } = ChildProcess.prototype;
  const calls = t.mock.method(ChildProcess.prototype, "spawn", function (opts) {
    return spawn.call(this, {
      ...opts, file: process.execPath, args: [process.execPath, "-e", "console.log('21.0.1')"],
    });
  });
  const probes = new Map();
  const inspect = () => probeTools(tools, true, false, undefined, probes);
  await inspect();
  await inspect();
  assert.equal(calls.mock.callCount(), 4);
  fs.appendFileSync(tools.javap, " updated");
  await inspect();
  assert.equal(calls.mock.callCount(), 5);
  await probeTools(tools, true, false);
  assert.equal(calls.mock.callCount(), 9);
});

function fixture(t) {
  const dir = fs.mkdtempSync(join(tmpdir(), "mc-javap-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const jar = join(dir, "test.jar");
  fs.writeFileSync(jar, "A");
  // Run a portable stand-in for javap, even on machines without a JDK.
  const { spawn } = ChildProcess.prototype;
  const calls = t.mock.method(ChildProcess.prototype, "spawn", function (opts) {
    const code =
      fs.readFileSync(jar, "utf8") === "!"
        ? "process.exit(1)"
        : "console.log(" + JSON.stringify(opts.args) + ".join(' '))";
    return spawn.call(this, {
      ...opts,
      file: process.execPath,
      args: [process.execPath, "-e", code],
    });
  });
  const read = (query = {}, signal, type = "Demo", bin = "javap") =>
    javap(bin, jar, type, { action: "bytecode", ...query }, signal);
  return { jar, read, count: () => calls.mock.callCount() };
}

test("reuse class output across pages, methods and overloads", async (t) => {
  const { read, count } = fixture(t);
  const first = await read({ method: "tick", limit: 1 });
  assert.equal(await read({ method: "tick", offset: 1 }), first);
  assert.equal(count(), 1);
  assert.equal(await read({ method: "use", parameterTypes: [] }), first);
  assert.match(first, /-s /);
  assert.equal(count(), 1);
  const members = await read({ action: "members" });
  assert.doesNotMatch(members, /-c /);
  assert.equal(await read({ action: "members", member: "tick" }), members);
  assert.equal(count(), 2);
  await read({}, undefined, "Other");
  await read({}, undefined, "Demo", "other-javap");
  assert.equal(count(), 4);
});

test("replace the JAR and invalidate results even for equal sizes", async (t) => {
  const { jar, read, count } = fixture(t);
  await read();
  const replacement = jar + ".new";
  fs.writeFileSync(replacement, "B");
  fs.renameSync(replacement, jar);
  await read();
  assert.equal(count(), 2);
  fs.unlinkSync(jar);
  await assert.rejects(read());
});

test("share concurrent reads, never reuse a failure or ignore cancellation", async (t) => {
  const { jar, read, count } = fixture(t);
  fs.writeFileSync(jar, "!");
  await assert.rejects(read(), /JAVAP_FAILED/);
  await assert.rejects(read(), /JAVAP_FAILED/);
  assert.equal(count(), 2);
  fs.writeFileSync(jar, "A");
  await Promise.all([read(), read({ offset: 40 })]);
  assert.equal(count(), 3);
  await assert.rejects(read({}, AbortSignal.abort()), { name: "AbortError" });
});
