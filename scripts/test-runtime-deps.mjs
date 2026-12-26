import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  createRuntimeLock,
  loadRuntimeLock,
  readRuntimeTargets,
  runtimeArtifactSpecs,
  syncRuntimeHostFields,
} from "../.pi/lib/runtime-pins.ts";
import { runRuntimeDeps } from "./runtime-deps.mjs";

const repo = fileURLToPath(new URL("../", import.meta.url));
const hostFile = "mod-repo.json";
const lockFile = "runtime-lock.json";
const manifest = "src/main/resources/META-INF/neoforge.mods.toml";
const fixtures = [
  hostFile,
  lockFile,
  "tools/game-test/project/build.gradle",
  "tools/client-check/acceptance/build.gradle",
  "tools/client-check/world-check/build.gradle",
  `tools/game-test/project/${manifest}`,
  `tools/client-check/world-check/${manifest}`,
  `reference/pi-lamp/${manifest}`,
];
const sha = (data) => createHash("sha256").update(data).digest("hex");

function differentValue(current, preferred, fallback) {
  return current === preferred ? fallback : preferred;
}

function workspace(t) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-runtime-deps-test-")));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  for (const file of fixtures) {
    fs.mkdirSync(dirname(join(root, file)), { recursive: true });
    fs.copyFileSync(join(repo, file), join(root, file));
  }
  const content = (name) => fs.readFileSync(join(root, name), "utf8");
  const read = (name) => JSON.parse(content(name));
  const write = (name, value) => fs.writeFileSync(join(root, name), JSON.stringify(value, null, 2) + "\n");
  const log = [];
  const run = (...argv) => runRuntimeDeps(argv, { root, report: (message) => log.push(message) });
  return { root, content, read, write, log, run };
}

function noNetwork(t) {
  return t.mock.method(globalThis, "fetch", async (url) => {
    assert.fail("Unexpected network request " + String(url));
  });
}

test("default check is offline and detects stale host checksums", async (t) => {
  const { content, read, write, run, log } = workspace(t);
  const fetch = noNetwork(t);
  const initialHost = content(hostFile);
  const initialLock = content(lockFile);
  await run();
  assert.equal(content(hostFile), initialHost);
  assert.equal(content(lockFile), initialLock);
  const changed = read(hostFile);
  changed.runtime.installerSha256 = differentValue(
    changed.runtime.installerSha256,
    "0".repeat(64),
    "1".repeat(64),
  );
  write(hostFile, changed);
  await assert.rejects(run(), /checksums differ/i);
  await run("update");
  assert.equal(read(hostFile).runtime.installerSha256, changed.runtime.installerSha256);
  assert.match(log.join("\n"), /runtime\.installerSha256[\s\S]+Preview only/);
  await run("update", "--write");
  assert.equal(content(hostFile), initialHost);
  assert.equal(content(lockFile), initialLock);
  assert.equal(fetch.mock.callCount(), 0);
});

test("update verifies exact npm release bytes, previews and writes the new lock", async (t) => {
  const { root, content, read, write, run, log } = workspace(t);
  const before = loadRuntimeLock(root);
  const config = read(hostFile);
  const version = differentValue(before.targets.zod, "3.25.75", "3.25.76");
  config.clientCheck.zodVersion = version;
  write(hostFile, config);
  const spec = runtimeArtifactSpecs(readRuntimeTargets(root)).zod;
  const metadataUrl = `https://registry.npmjs.org/zod/${version}`;
  const body = "verified test package";
  const integrity = "sha512-" + createHash("sha512").update(body).digest("base64");
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(String(url));
    if (String(url) === metadataUrl) {
      return Response.json({
        name: "zod",
        version,
        dist: { tarball: spec.url, integrity },
      });
    }
    assert.equal(String(url), spec.url);
    return new Response(body);
  });
  await assert.rejects(run(), /targets differ/i);
  await run("update");
  assert.deepEqual(read(lockFile), before);
  assert.ok(log.includes(`zod ${before.targets.zod} -> ${version}`));
  assert.deepEqual(calls, [metadataUrl, spec.url]);
  await run("update", "--write");
  const after = loadRuntimeLock(root);
  assert.deepEqual(after.artifacts.zod, { ...spec, size: Buffer.byteLength(body), sha256: sha(body) });
  assert.deepEqual({ ...after.artifacts, zod: before.artifacts.zod }, before.artifacts);
  const saved = content(lockFile);
  await run("update", "--write");
  assert.equal(content(lockFile), saved);
  assert.equal(calls.length, 4);
  await run();
});

test("update checks the published Gradle checksum and syncs the old host field", async (t) => {
  const { root, read, write, run } = workspace(t);
  const config = read(hostFile);
  config.compile.gradleVersion = differentValue(config.compile.gradleVersion, "9.2.0", "9.2.1");
  write(hostFile, config);
  const { gradle: spec } = runtimeArtifactSpecs(readRuntimeTargets(root));
  const archive = "Gradle test fixture";
  const checks = [spec.url + ".sha256", spec.url, spec.mirrorUrl];
  t.mock.method(globalThis, "fetch", async (url) => {
    const expected = checks.shift();
    assert.equal(String(url), expected);
    if (expected.endsWith(".sha256")) return new Response(sha(archive));
    if (expected === spec.url) return new Response("unavailable", { status: 503 });
    return new Response(archive);
  });
  await run("update", "--write");
  assert.deepEqual(checks, []);
  assert.equal(read(hostFile).compile.gradleDistributionSha256, sha(archive));
  assert.equal(loadRuntimeLock(root).artifacts.gradle.size, Buffer.byteLength(archive));
});

test("update rejects mismatched bytes and unsupported target changes without writing", async (t) => {
  const { root, content, read, write, run } = workspace(t);
  const config = read(hostFile);
  const version = differentValue(config.clientCheck.zodVersion, "3.25.75", "3.25.76");
  config.clientCheck.zodVersion = version;
  write(hostFile, config);
  const host = content(hostFile);
  const lock = content(lockFile);
  const { zod } = runtimeArtifactSpecs(readRuntimeTargets(root));
  const digest = createHash("sha512").update("published bytes").digest("base64");
  const fetch = t.mock.method(globalThis, "fetch", async (url) => {
    if (String(url) === zod.url) return new Response("modified bytes");
    return Response.json({ name: "zod", version, dist: { tarball: zod.url, integrity: "sha512-" + digest } });
  });
  await assert.rejects(run("update", "--write"), /RUNTIME_DIGEST/);
  assert.equal(content(hostFile), host);
  assert.equal(content(lockFile), lock);
  config.compile.mdk.revision = differentValue(config.compile.mdk.revision, "f".repeat(40), "e".repeat(40));
  write(hostFile, config);
  await assert.rejects(run("update", "--write"), /Supply --sha256 mdk=/);
  config.runtime.version = differentValue(config.runtime.version, "21.1.269", "21.1.268");
  write(hostFile, config);
  await assert.rejects(run("update", "--write"), /RUNTIME_ALIGNMENT/);
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(content(lockFile), lock);
});

test("prefetch writes only selected platform archives and reuses valid cache files", async (t) => {
  const { root, content, read, write, run } = workspace(t);
  const versions = readRuntimeTargets(root);
  const specs = runtimeArtifactSpecs(versions);
  const actual = new Map(Object.entries(specs).map(([id, spec]) => [spec.url, id]));
  const lock = createRuntimeLock(versions,
    Object.fromEntries(Object.keys(specs).map((id) => [id, { size: Buffer.byteLength(id), sha256: sha(id) }])),
  );
  write(lockFile, lock);
  write(hostFile, syncRuntimeHostFields(read(hostFile), lock));
  const host = content(hostFile);
  const cache = join(root, "isolated cache");
  const launcher = join(root, "launcher_profiles.json");
  const state = join(root, "preparation.json");
  fs.writeFileSync(launcher, "player profiles");
  fs.writeFileSync(state, "workspace state");
  const args = ["prefetch", "--cache", cache, "--target", "play", "--platform", "darwin-arm64"];
  const requests = [];
  let damaged = false;
  t.mock.method(globalThis, "fetch", async (url) => {
    requests.push(String(url));
    return new Response(damaged ? "invalid bytes" : actual.get(String(url)));
  });
  await run(...args);
  assert.deepEqual(requests, [specs.neoforge.url, specs["temurin-darwin-arm64"].url]);
  assert.deepEqual(fs.readdirSync(cache).sort(),
    [specs.neoforge.name, specs["temurin-darwin-arm64"].name].sort());
  await run(...args);
  assert.equal(requests.length, 2);
  await assert.rejects(run(...args, "--artifact", "temurin-win32-x64"), /not available/);
  await assert.rejects(
    run("prefetch", "--cache", cache, "--platform", "all", "--artifact", "temurin-all"),
    /not available/,
  );
  await assert.rejects(run(...args, "--artifact", "modlens"), /not available/);
  assert.equal(requests.length, 2);
  const nodePackages = ["prefetch", "--platform", "all", "--target", "client", "--cache", cache,
    "--artifact", "zod", "--artifact", "modlens"];
  await run(...nodePackages);
  assert.deepEqual(requests.slice(2), [specs.modlens.url, specs.zod.url]);
  const file = join(cache, specs.neoforge.name);
  fs.writeFileSync(file, "corrupt");
  await assert.rejects(run(...args), /already exists with different contents/);
  assert.equal(requests.length, 4);
  damaged = true;
  await assert.rejects(run(...args, "--repair"), /RUNTIME_(SIZE|DIGEST)/);
  assert.equal(fs.readFileSync(file, "utf8"), "corrupt");
  damaged = false;
  await run(...args, "--repair");
  assert.equal(fs.readFileSync(file, "utf8"), "neoforge");
  assert.equal(fs.readdirSync(cache).length, 4);
  assert.equal(content(hostFile), host);
  assert.equal(fs.readFileSync(launcher, "utf8"), "player profiles");
  assert.equal(fs.readFileSync(state, "utf8"), "workspace state");
});
