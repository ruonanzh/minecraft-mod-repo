import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "../vendor/smol-toml/index.cjs";
import { runtimeCompatibility } from "../.pi/lib/runtime-compatibility.ts";

const gameTest = "tools/game-test/project";
const worldCheck = "tools/client-check/world-check";
const menuCheck = "tools/client-check/acceptance";
const lamp = "reference/pi-lamp";

export function checkRuntimeAlignment(root, targets) {
  const expect = (file, field, actual, expected) => {
    if (String(actual) !== String(expected))
      throw Error(
        `RUNTIME_ALIGNMENT: ${file} ${field} targets ${actual}, expected ${expected}.`,
      );
  };
  for (const project of [gameTest, worldCheck, menuCheck]) {
    const file = `${project}/build.gradle`;
    const build = readFileSync(join(root, file), "utf8");
    expect(
      file,
      "ModDevGradle",
      build.match(/id 'net\.neoforged\.moddev' version '([^']+)'/)?.[1],
      targets.modDevGradle,
    );
    expect(
      file,
      "JDK",
      build.match(/JavaLanguageVersion\.of\((\d+)\)/)?.[1],
      targets.sdkMajor,
    );
    expect(
      file,
      "NeoForge",
      build.match(/\benable\s*\{\s*version\s*=\s*'([^']+)'/)?.[1],
      targets.neoforge,
    );
  }
  for (const project of [gameTest, worldCheck, lamp]) {
    const file = `${project}/src/main/resources/META-INF/neoforge.mods.toml`;
    const { dependencies, mods } = parse(
      readFileSync(join(root, file), "utf8"),
    );
    const ranges = new Map(
      (dependencies?.[mods?.[0]?.modId] ?? []).map(
        ({ modId, versionRange }) => [modId, versionRange],
      ),
    );
    expect(
      file,
      "Minecraft",
      ranges.get("minecraft"),
      `[${targets.minecraft}]`,
    );
    expect(file, "NeoForge", ranges.get("neoforge"), `[${targets.neoforge},)`);
  }
  runtimeCompatibility(targets.minecraft, targets.neoforge);
}
