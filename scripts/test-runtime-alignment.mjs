import assert from "node:assert/strict";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { readRuntimeTargets } from "../.pi/lib/runtime-pins.ts";
import { checkRuntimeAlignment } from "./runtime-alignment.mjs";

const root = resolve(import.meta.dirname, "..");
const targets = readRuntimeTargets(root);
const gradleProjects = [
  "tools/game-test/project",
  "tools/client-check/acceptance",
  "tools/client-check/world-check",
];
const modProjects = [
  "tools/game-test/project",
  "tools/client-check/world-check",
  "reference/pi-lamp",
];

function projectFixture(t) {
  const temp = mkdtempSync(join(tmpdir(), "mc-alignment-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  for (const directory of new Set([...gradleProjects, ...modProjects]))
    cpSync(join(root, directory), join(temp, directory), { recursive: true });
  return temp;
}

test("GameTest, client checks and the lamp template agree with the declared targets", () => {
  checkRuntimeAlignment(root, targets);
});

test("runtime alignment catches a detached Gradle plugin or Minecraft dependency", (t) => {
  const temp = projectFixture(t);
  const menu = join(temp, "tools/client-check/acceptance/build.gradle");
  const original = readFileSync(menu, "utf8");
  writeFileSync(menu, original.replace(targets.modDevGradle, "2.0.999"));
  assert.throws(
    () => checkRuntimeAlignment(temp, targets),
    /acceptance\/build.gradle ModDevGradle/,
  );
  writeFileSync(menu, original);
  assert.throws(
    () => checkRuntimeAlignment(temp, { ...targets, minecraft: "1.21.999" }),
    /game-test\/project\/.*neoforge\.mods\.toml Minecraft/,
  );
  checkRuntimeAlignment(root, targets);
});

test("updated projects still require reviewed Mojang and NeoForge file pins", (t) => {
  const temp = projectFixture(t);
  const next = { ...targets, minecraft: "99.1.0" };
  const manifest = "src/main/resources/META-INF/neoforge.mods.toml";
  for (const project of modProjects) {
    const file = join(temp, project, manifest);
    const source = readFileSync(file, "utf8");
    writeFileSync(
      file,
      source.replace(`[${targets.minecraft}]`, `[${next.minecraft}]`),
    );
  }
  assert.throws(
    () => checkRuntimeAlignment(temp, next),
    /RUNTIME_ALIGNMENT:.*Mojang.*99\.1\.0/,
  );

  const nextNeoForge = { ...targets, neoforge: "99.1.1" };
  for (const project of modProjects) {
    const file = join(temp, project, manifest);
    const source = readFileSync(join(root, project, manifest), "utf8");
    writeFileSync(
      file,
      source.replace(`[${targets.neoforge},)`, `[${nextNeoForge.neoforge},)`),
    );
  }
  for (const project of gradleProjects) {
    const file = join(temp, project, "build.gradle");
    const source = readFileSync(file, "utf8");
    writeFileSync(
      file,
      source.replace(
        `version = '${targets.neoforge}'`,
        `version = '${nextNeoForge.neoforge}'`,
      ),
    );
  }
  assert.throws(
    () => checkRuntimeAlignment(temp, nextNeoForge),
    /RUNTIME_ALIGNMENT:.*NeoForge.*99\.1\.1/,
  );
});
