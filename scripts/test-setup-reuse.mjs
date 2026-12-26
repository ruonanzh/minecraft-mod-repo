import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import test from "node:test";
import * as play from "../.pi/lib/runtime-play.ts";
import * as launcher from "../.pi/lib/launcher-game.ts";
import { runtimeCompatibility } from "../.pi/lib/runtime-compatibility.ts";
import { readRuntimeTargets } from "../.pi/lib/runtime-pins.ts";

const { minecraft, neoforge } = readRuntimeTargets();
const { neoForge } = runtimeCompatibility(minecraft, neoforge);
const mapping =
  "libraries/net/minecraft/client/" +
  neoForge.neoFormVersion +
  "/client-" +
  neoForge.neoFormVersion +
  "-mappings.txt";
function temp(t) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "setup shared ")));
  t.after(() =>
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 4 }),
  );
  return root;
}
function put(file, data) {
  fs.mkdirSync(dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  return file;
}
function pin(data) {
  return {
    size: Buffer.byteLength(data),
    sha1: createHash("sha1").update(data).digest("hex"),
  };
}

test("installer can read the verified mapping as its only extra classpath resource", (t) => {
  const root = temp(t);
  const stage = join(root, "staging");
  const jar = put(join(root, "installer.jar"), "installer");
  put(join(stage, mapping), "mappings");
  put(join(stage, "libraries/unrelated.class"), "unrelated");
  const args = play.installerArgs(jar, stage);
  assert.deepEqual(args.slice(2), [
    "net.minecraftforge.installer.SimpleInstaller",
    "--installClient",
    stage,
  ]);
  assert.equal(args[0], "-cp");
  const entries = args[1].split(delimiter).map((part) => resolve(stage, part));
  assert.equal(entries.length, 2);
  assert.equal(entries[0], jar);
  const files = fs
    .readdirSync(entries[1], { recursive: true })
    .filter((p) => fs.statSync(join(entries[1], p)).isFile());
  assert.deepEqual(files, [
    join("maven", "minecraft", minecraft, "client_mappings.txt"),
  ]);
  assert.equal(fs.readFileSync(join(entries[1], files[0]), "utf8"), "mappings");
});

test("NeoForm imports only valid play inputs and keeps them independent of Launcher files", async (t) => {
  const root = temp(t);
  const gradle = join(root, "gradle-home");
  const cache = join(root, "bootstrap/cache");
  const launcherRoot = join(root, "launcher");
  const patch = "net/example/patch.jar";
  const pins = {
    neoForge: { ...neoForge, binaryPatcher: { file: patch, ...pin("patch") } },
    mojang: {
      developmentDownloads: {
        client_mappings: { extension: "txt", ...pin("map") },
      },
    },
  };
  const url = new URL(
    "../.pi/lib/launcher-game.ts?play-cache",
    import.meta.url,
  );
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (
        context.parentURL === url.href &&
        specifier === "./runtime-compatibility.ts"
      )
        return {
          shortCircuit: true,
          url:
            "data:text/javascript," +
            encodeURIComponent(
              "export const runtimeCompatibility=()=>" +
                "(" +
                JSON.stringify(pins) +
                ")",
            ),
        };
      return next(specifier, context);
    },
  });
  t.after(() => hook.deregister());
  const { configureLauncherGradle } = await import(url);
  const clientJar = put(join(launcherRoot, "client.jar"), "client");
  const game = {
    launcherRoot,
    assetsRoot: join(launcherRoot, "assets"),
    clientJar,
    client: pin("client"),
    clientStat: fs.statSync(clientJar),
    manifest: {},
    indexId: "17",
  };
  const mapSource = put(join(cache, mapping), "bad");
  const patchSource = put(join(launcherRoot, "libraries", patch), "patch");
  const sources = [];
  const configure = () => configureLauncherGradle(game, gradle, undefined, {
    record: (...entry) => sources.push(entry),
  });
  const { PI_NFRT_HOME: home } = await configure();
  const mapTarget = join(
    home,
    "artifacts",
    "minecraft_" + minecraft + "_client_mappings.txt",
  );
  const patchTarget = join(home, "artifacts", patch);
  assert.ok(!fs.existsSync(mapTarget));
  assert.equal(fs.readFileSync(patchTarget, "utf8"), "patch");
  assert.deepEqual(sources, [["Binary patcher", "launcher"]]);
  sources.length = 0;
  put(mapSource, "map");
  await configure();
  assert.deepEqual(sources, [
    ["Binary patcher", "neoform"],
    ["Client mappings", "play"],
  ]);
  assert.equal(fs.readFileSync(mapTarget, "utf8"), "map");
  put(patchTarget, "overwritten");
  assert.equal(fs.readFileSync(patchSource, "utf8"), "patch");
  fs.unlinkSync(patchTarget);
  fs.unlinkSync(patchSource);
  put(join(cache, "libraries", patch), "patch");
  await configure();
  assert.equal(fs.readFileSync(patchTarget, "utf8"), "patch");
  const signal = AbortSignal.abort();
  await assert.rejects(configureLauncherGradle(game, gradle, signal), {
    name: "AbortError",
  });
});

test("Gradle candidates use Maven paths and skip missing, modified and unsafe files", async (t) => {
  const root = temp(t);
  const launcherRoot = join(root, "launcher");
  const bootstrap = join(root, "bootstrap");
  const repo = join(root, "private-maven");
  const libraries = [];
  function library(path, data, base = launcherRoot) {
    libraries.push({ downloads: { artifact: { path, ...pin("valid") } } });
    if (data) return put(join(base, "libraries", path), data);
  }
  const good = "com/example/a/1/a-1.jar";
  const zip = "com/example/b/2/b-2.zip";
  const source = library(good, "valid");
  library(zip, "valid", join(bootstrap, "cache"));
  library("com/example/c/1/c-1.jar", "wrong");
  library("com/example/d/1/d-1.jar");
  library("com/example/e/1/e-1.pom", "valid");
  library("../outside.jar", "valid");
  const bad = "com/example/bad/1/bad-1.jar";
  library(bad, "wrong");
  put(join(bootstrap, "cache/libraries", bad), "valid");
  const redirect = join(launcherRoot, "libraries/com/example/redirect");
  put(join(root, "linked/1/redirect-1.jar"), "valid");
  fs.symlinkSync(
    join(root, "linked"),
    redirect,
    process.platform === "win32" ? "junction" : "dir",
  );
  library("com/example/redirect/1/redirect-1.jar");
  libraries.push({}, null);
  const args = await launcher.stageGradleLibraries(
    { launcherRoot, manifest: { libraries } },
    bootstrap,
    repo,
  );
  assert.deepEqual(args, ["-Dmaven.repo.local=" + repo]);
  assert.equal(fs.readFileSync(join(repo, good), "utf8"), "valid");
  assert.equal(fs.readFileSync(join(repo, zip), "utf8"), "valid");
  const files = fs
    .readdirSync(repo, { recursive: true })
    .filter((p) => fs.statSync(join(repo, p)).isFile());
  assert.equal(files.length, 3);
  assert.equal(fs.readFileSync(join(repo, bad), "utf8"), "valid");
  assert.ok(!fs.existsSync(join(root, "outside.jar")));
  put(join(repo, good), "changed");
  assert.equal(fs.readFileSync(source, "utf8"), "valid");
  const empty = join(root, "empty");
  assert.deepEqual(
    await launcher.stageGradleLibraries(
      { launcherRoot, manifest: {} },
      bootstrap,
      empty,
    ),
    [],
  );
  assert.ok(!fs.existsSync(empty));
  await assert.rejects(
    launcher.stageGradleLibraries(
      { launcherRoot, manifest: { libraries } },
      bootstrap,
      empty,
      AbortSignal.abort(),
    ),
    { name: "AbortError" },
  );
});
