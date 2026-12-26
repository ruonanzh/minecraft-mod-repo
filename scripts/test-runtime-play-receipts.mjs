import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import * as layout from "../.pi/lib/runtime-layout.ts";
import { readRuntimeTargets } from "../.pi/lib/runtime-pins.ts";

const targets = readRuntimeTargets();
const launcherRoot = join("fixtures", "launcher");

test("play receipts survive a ModDevGradle upgrade and can read existing installations", () => {
  const installedWith = { ...targets, modDevGradle: "2.0.150" };
  const upgraded = { ...targets, modDevGradle: "2.0.151" };
  const name =
    "installed-" + createHash("sha256").update(launcherRoot).digest("hex") + ".json";
  const previousReceipt = join(layout.runtimeBuildRoot(installedWith), "bootstrap", name);
  const existing = layout.runtimePlayReceiptPaths(installedWith, launcherRoot);
  const afterUpgrade = layout.runtimePlayReceiptPaths(upgraded, launcherRoot);

  assert.notEqual(layout.runtimeBuildRoot(installedWith), layout.runtimeBuildRoot(upgraded));
  assert.equal(afterUpgrade.legacy, previousReceipt);
  assert.deepEqual(afterUpgrade, existing);
  assert.notEqual(afterUpgrade.current, previousReceipt);
});

test("play receipts remain scoped to the launcher root and play versions", () => {
  const otherLauncher = join("fixtures", "different-launcher");
  const previous = layout.runtimePlayReceiptPaths(targets, launcherRoot);
  for (const next of [
    layout.runtimePlayReceiptPaths(targets, otherLauncher),
    layout.runtimePlayReceiptPaths({ ...targets, minecraft: "1.21.101" }, launcherRoot),
    layout.runtimePlayReceiptPaths({ ...targets, neoforge: "21.1.99999" }, launcherRoot),
  ]) {
    assert.notEqual(next.current, previous.current);
    assert.notEqual(next.legacy, previous.legacy);
  }
});

test("play checks verify legacy receipts after an upgrade and prefer current receipts", async (t) => {
  const home = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-play-receipts-")));
  const homeKey = process.platform === "win32" ? "USERPROFILE" : "HOME";
  const priorHome = process.env[homeKey];
  process.env[homeKey] = home;
  t.after(() => {
    if (priorHome === undefined) delete process.env[homeKey];
    else process.env[homeKey] = priorHome;
    fs.rmSync(home, { recursive: true, force: true });
  });

  const root = join(home, "launcher");
  const mods = join(root, "mods");
  const put = (file, bytes) => {
    fs.mkdirSync(dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes);
  };
  const hash = (bytes, algorithm = "sha256") =>
    createHash(algorithm).update(bytes).digest("hex");
  const version = `neoforge-${targets.neoforge}`;
  const versionFile = join(root, "versions", version, version);
  const neoForgeJar = `libraries/net/neoforged/neoforge/${targets.neoforge}/${version}`;
  const vanillaJar = "fixture client";
  const universalJar = "fixture universal";
  const manifest = JSON.stringify({ libraries: [] });
  fs.mkdirSync(mods, { recursive: true });
  put(versionFile + ".json", manifest);
  put(versionFile + ".jar", vanillaJar);
  put(join(root, neoForgeJar + "-universal.jar"), universalJar);
  const generated = [
    neoForgeJar + "-client.jar",
    "libraries/net/minecraft/client/fixture/client-fixture-srg.jar",
    "libraries/net/minecraft/client/fixture/client-fixture-extra.jar",
  ];
  for (const file of generated) put(join(root, file), file);
  const recorded = Object.fromEntries(generated.map((file) => [file, hash(file)]));

  const runtime = new URL("../.pi/lib/runtime-play.ts?receipt-check", import.meta.url);
  const upgraded = { ...targets, modDevGradle: "2.0.151" };
  const bootstrap = join(layout.runtimeBuildRoot(upgraded), "bootstrap");
  const binding = { phase: "actual", launcherRoot: root, modInstallDir: mods };
  const launcherVersion = {
    client: { size: Buffer.byteLength(vanillaJar), sha1: hash(vanillaJar, "sha1") },
  };
  const neoForge = {
    neoFormVersion: "fixture",
    versionManifestSha256: hash(manifest),
    universal: { size: Buffer.byteLength(universalJar), sha1: hash(universalJar, "sha1") },
    legacyGeneratedSha256: [],
  };
  const mocks = {
    "./game-paths.ts": `export const checkGamePathsWithVersion = () => (${JSON.stringify({ binding, launcherVersion })});
      export const activateBinding = () => {};
      export const assertGameBinding = () => {};
      export const checkGamePaths = () => {};`,
    "./runtime-java.ts": `export const layout = () => (${JSON.stringify({ bootstrap })});
      export const resolveJava = async () => ({ java: "fixture-java" });`,
    "./runtime-compatibility.ts": `export const runtimeCompatibility = () => (${JSON.stringify({ neoForge })});`,
    "./launcher-game.ts": `export const assertLauncherClientUnchanged = () => {};
      export const assertVanillaClientPin = () => {};
      export const developmentDownload = () => {};`,
  };
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL === runtime.href && Object.hasOwn(mocks, specifier))
        return {
          url: "data:text/javascript," + encodeURIComponent(mocks[specifier]),
          shortCircuit: true,
        };
      return next(specifier, context);
    },
  });
  t.after(() => hooks.deregister());
  const { play } = await import(runtime);
  const check = () => play(home, false);
  const { current, legacy } = layout.runtimePlayReceiptPaths(upgraded, root);

  await assert.rejects(check, { code: "UNVERIFIED_RUNTIME" });
  put(legacy, JSON.stringify(recorded));
  assert.deepEqual(await check(), []);
  assert.equal(fs.existsSync(current), false);
  put(current, JSON.stringify(recorded));
  put(legacy, "{}");
  assert.deepEqual(await check(), []);
  put(join(root, generated[0]), "changed fixture");
  await assert.rejects(check, { code: "EXISTING_FILE_CONFLICT" });
});
