import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { MAX_RUNTIME_BYTES } from "../.pi/lib/runtime-files.ts";
import {
  createRuntimeLock,
  loadRuntimeLock,
  readRuntimeLock,
  readRuntimeTargets,
  syncRuntimeHostFields,
  validateRuntimeLock,
} from "../.pi/lib/runtime-pins.ts";

const repo = fileURLToPath(new URL("../", import.meta.url));
const configName = "mod-repo.json";
const lockName = "runtime-lock.json";
const read = (root, file) =>
  JSON.parse(fs.readFileSync(join(root, file), "utf8"));
const write = (root, file, value) =>
  fs.writeFileSync(join(root, file), `${JSON.stringify(value, null, 2)}\n`);

function fixture(t) {
  const root = fs.mkdtempSync(join(tmpdir(), "minecraft-runtime-pins-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const file of [configName, lockName])
    fs.copyFileSync(join(repo, file), join(root, file));
  return root;
}

test("the checked-in lock supplies the existing direct archives and the embedded Wrapper", () => {
  const config = read(repo, configName);
  const lock = loadRuntimeLock();
  const { artifacts } = lock;
  assert.deepEqual(lock.targets, readRuntimeTargets());
  assert.equal(artifacts.mdk.sha256, config.compile.mdk.archiveSha256);
  assert.equal(
    artifacts.gradle.sha256,
    config.compile.gradleDistributionSha256,
  );
  assert.equal(artifacts.neoforge.sha256, config.runtime.installerSha256);
  assert.equal(artifacts.wrapper.sha256, config.compile.wrapperJarSha256);
  assert(Number.isSafeInteger(artifacts.wrapper.size));
  assert(
    artifacts.wrapper.size > 0 && artifacts.wrapper.size <= MAX_RUNTIME_BYTES,
  );
  assert.equal(artifacts.wrapper.url, artifacts.mdk.url);
  assert.equal(
    artifacts.wrapper.entry,
    `${artifacts.mdk.name.slice(0, -4)}/gradle/wrapper/gradle-wrapper.jar`,
  );
  assert.deepEqual(
    Object.values(artifacts)
      .filter((artifact) => artifact.platform)
      .map(({ platform, arch }) => [platform, arch]),
    [
      ["win32", "x64"],
      ["darwin", "arm64"],
      ["darwin", "x64"],
    ],
  );
});

test("lock drift in source coordinates or archive information is detected offline", (t) => {
  const root = fixture(t);
  for (const mutate of [
    (lock) => {
      lock.artifacts.mdk.name = "different.zip";
    },
    (lock) => {
      lock.artifacts.neoforge.url = "https://maven.neoforged.net/other.jar";
    },
    (lock) => {
      lock.artifacts.modlens.size++;
    },
    (lock) => {
      const { wrapper } = lock.artifacts;
      wrapper.size = wrapper.size === 1 ? 2 : wrapper.size - 1;
    },
    (lock) => {
      lock.artifacts.wrapper.size = String(lock.artifacts.wrapper.size);
    },
    (lock) => {
      lock.artifacts.wrapper.size = MAX_RUNTIME_BYTES + 1;
    },
    (lock) => {
      lock.artifacts.zod.sha256 = "a".repeat(64);
    },
    (lock) => {
      lock.artifacts["temurin-win32-x64"].arch = "arm64";
    },
  ]) {
    const lock = read(repo, lockName);
    mutate(lock);
    write(root, lockName, lock);
    assert.throws(() => loadRuntimeLock(root), {
      code: "RUNTIME_LOCK_INVALID",
    });
  }
});

test("a changed target preserves access to the old lock and can generate a checked candidate", (t) => {
  const root = fixture(t);
  const config = read(root, configName);
  const nextGradle =
    config.compile.gradleVersion === "9.2.2" ? "9.2.3" : "9.2.2";
  config.compile.gradleVersion = nextGradle;
  write(root, configName, config);
  assert.throws(() => loadRuntimeLock(root), { code: "RUNTIME_LOCK_MISMATCH" });
  const targets = readRuntimeTargets(root);
  const old = readRuntimeLock(root);
  const checks = Object.fromEntries(
    Object.entries(old.artifacts).map(([id, { size, sha256 }]) => [
      id,
      { size, sha256 },
    ]),
  );
  checks.gradle = { size: 1234, sha256: "4".repeat(64) };
  const candidate = createRuntimeLock(targets, checks);
  assert.equal(candidate.artifacts.gradle.name, `gradle-${nextGradle}-bin.zip`);
  assert.throws(() => validateRuntimeLock(config, candidate), {
    code: "RUNTIME_LOCK_MISMATCH",
  });
  const updated = syncRuntimeHostFields(config, candidate);
  assert.equal(updated.compile.gradleDistributionSha256, checks.gradle.sha256);
  assert.equal(
    updated.compile.mdk.archiveSha256,
    config.compile.mdk.archiveSha256,
  );
  assert.equal(updated.compile.gradleVersion, nextGradle);
  assert.deepEqual(validateRuntimeLock(updated, candidate), candidate);
});

test("a missing lock leaves the target versions readable", (t) => {
  const root = fixture(t);
  fs.unlinkSync(join(root, lockName));
  assert.deepEqual(readRuntimeTargets(root), readRuntimeTargets());
  assert.throws(() => loadRuntimeLock(root), { code: "RUNTIME_LOCK_INVALID" });
});

test("MDK targets stay within the NeoForgeMDKs organization", (t) => {
  const root = fixture(t);
  const config = read(root, configName);
  for (const repository of [
    "NeoForgeMDKs/.",
    "NeoForgeMDKs/..",
    "DifferentOrg/MDK",
  ]) {
    config.compile.mdk.repository = repository;
    write(root, configName, config);
    assert.throws(() => readRuntimeTargets(root), {
      code: "RUNTIME_TARGETS_INVALID",
    });
  }
});
