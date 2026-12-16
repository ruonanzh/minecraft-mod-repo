import fs from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import type { developmentPaths } from "../../.pi/lib/runtime-java.ts";
import { safe } from "../../.pi/lib/runtime-files.ts";

// Gradle's module cache uses SHA-1 directories. Verify bytes against independent SHA-256 pins.
const epoll = [
  [
    "4f65a9002fb4f9f9714b841df6b357a15f47160",
    ".pom",
    "aca078176e58c0b3ac3258da081e6f9a9866028ceb62cfbb364f2510ac642283",
  ],
  [
    "54188f271e388e7f313aea995e82f58ce2cdb809",
    "-linux-x86_64.jar",
    "1e83fc9f82e5415cdbb688c6a5c6bbbd7d198e9fdd6fdf64b3dc5d54dd1acfd0",
  ],
  [
    "5514744c588190ffda076b35a9b8c9f24946a960",
    "-linux-aarch_64.jar",
    "93b5fe8f3829dcb5e033d8d40d59159366ff4cf8266c903bbd6a4aeed9e59bac",
  ],
];
export function gameTestMissing(gradleHome: string) {
  const cache = join(gradleHome, "caches/modules-2/files-2.1");
  const missing: string[] = [];
  for (const [key, suffix, sha] of epoll) {
    const name = "netty-transport-native-epoll-4.1.97.Final" + suffix;
    const file = join(
      cache,
      "io.netty/netty-transport-native-epoll/4.1.97.Final",
      key,
      name,
    );
    if (
      !safe(file)?.isFile() ||
      createHash("sha256").update(fs.readFileSync(file)).digest("hex") !== sha
    )
      missing.push(name);
  }
  for (const [dir, name] of [
    ["net.neoforged/neoforge/21.1.268", "neoforge-21.1.268-userdev.jar"],
    ["net.neoforged/moddev-gradle/2.0.150", "moddev-gradle-2.0.150.jar"],
  ]) {
    const root = join(cache, dir);
    if (
      !safe(root)?.isDirectory() ||
      !fs.readdirSync(root).some((key) => safe(join(root, key, name))?.isFile())
    )
      missing.push(name);
  }
  return missing;
}

export async function prepareGameTest(
  paths: Awaited<ReturnType<typeof developmentPaths>>,
  signal?: AbortSignal,
) {
  const { runGradle } = await import("../../.pi/lib/mod-build.ts");
  const project = fs.mkdtempSync(join(paths.buildRoot, "prepare-"));
  try {
    fs.cpSync(join(import.meta.dirname, "project"), project, {
      recursive: true,
    });
    const result = await runGradle(
      paths,
      project,
      [
        "classes",
        "writeGameTestServerLegacyClasspath",
        "prepareGameTestServerRun",
      ],
      signal,
    );
    if (result.code !== 0) throw Error("GAMETEST_PREPARATION_FAILED");
  } finally {
    fs.rmSync(project, { recursive: true, force: true, maxRetries: 3 });
  }
}
