import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";

const root = resolve(import.meta.dirname, "..");
const read = (file) => readFileSync(join(root, file), "utf8");
const config = JSON.parse(read("mod-repo.json"));

test("the target is a NeoForge JAR under the selected profile on both platforms", () => {
  assert.equal(config.modType, "java-jar");
  assert.equal(config.game.version, "1.21.1");
  assert.deepEqual([...config.game.platforms].sort(), ["mac", "windows"]);
  assert.equal(config.loader, "neoforge");
  assert.equal(config.runtime.version, "21.1.268");
  assert.equal(config.entry.manifestFile, "META-INF/neoforge.mods.toml");
  assert.equal(config.modInstall.relativeTo, "gameDir");
  for (const platform of config.game.platforms) assert.equal(config.modInstall.path[platform], "mods");
  assert.ok(config.artifacts.jar.endsWith(".jar"));
  assert.equal(config.workshop.supported, false);
  assert.equal(config.game.steamAppId, undefined);
  assert.equal(config.game.executable, undefined);
  assert.equal(config.additionalTools, undefined);
});

test("the Java build and installer pins describe a single portable toolchain", () => {
  const { compile, runtime } = config;
  assert.equal(compile.sdk, "jdk");
  assert.equal(compile.sdkMajor, 21);
  assert.equal(compile.modDevGradleVersion, "2.0.150");
  const lock = JSON.parse(read("runtime-lock.json"));
  assert.match(compile.gradleVersion, /^\d+(?:\.\d+){1,3}(?:-[a-zA-Z0-9]+(?:[.-][a-zA-Z0-9]+)*)?$/);
  assert.equal(lock.targets.gradle, compile.gradleVersion);
  assert.equal(lock.artifacts.gradle.name, `gradle-${compile.gradleVersion}-bin.zip`);
  assert.equal(compile.mdk.repository, "NeoForgeMDKs/MDK-1.21.1-ModDevGradle");
  assert.match(compile.mdk.revision, /^[a-f0-9]{40}$/);
  const digests = [runtime.installerSha256, compile.mdk.archiveSha256,
    compile.gradleDistributionSha256, compile.wrapperJarSha256];
  for (const hash of digests) assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(new Set(digests).size, digests.length);
  assert.doesNotMatch(JSON.stringify(config), /[a-z]:[\\/]|\/Users\/|\/home\//i);
});

test("the lamp manifest, source, recipe and block models agree", () => {
  const lamp = "reference/pi-lamp/src/main/";
  const files = lamp + "resources/";
  const json = (file) => JSON.parse(read(files + file + ".json"));
  const toml = read(files + config.entry.manifestFile);
  assert.ok(toml.includes('modId="pi_lamp"'));
  assert.ok(toml.includes('versionRange="[' + config.game.version + ']"'));
  assert.ok(toml.includes('versionRange="[' + config.runtime.version + ',)"'));
  assert.ok(read(lamp + "java/dev/gameragent/lamp/PiLamp.java").includes('@Mod("pi_lamp")'));
  assert.equal(json("data/pi_lamp/recipe/waystation_lamp").result.id, "pi_lamp:waystation_lamp");
  const variants = json("assets/pi_lamp/blockstates/waystation_lamp").variants;
  for (const state of ["lit=false", "lit=true"]) {
    const file = variants[state].model.replace("pi_lamp:", "assets/pi_lamp/models/");
    for (const texture of Object.values(json(file).textures)) {
      const png = texture.replace("pi_lamp:", "assets/pi_lamp/textures/") + ".png";
      const image = readFileSync(join(root, files, png));
      assert.equal(image.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    }
  }
});

test("the Git index excludes player directories, local state, game data and links", () => {
  const entries = execFileSync("git", ["ls-files", "--stage", "-z"], { cwd: root, encoding: "utf8" });
  for (const row of entries.split("\0").filter(Boolean)) {
    const name = row.slice(row.indexOf("\t") + 1);
    assert.doesNotMatch(row, /^120000 /, name);
    assert.doesNotMatch(name, /^(?:your_mods|decompiled|node_modules|saves|runs)\//i);
    assert.doesNotMatch(name, /(?:^|\/)(?:\.pi-mod|\.gamer-agent\.local|launcher_profiles[^/]*|launcher_accounts[^/]*)\.json$/i);
  }
});
