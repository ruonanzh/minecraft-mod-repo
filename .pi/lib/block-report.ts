import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import {
  assertVanillaClientPin,
  type launcherGameInputs,
} from "./launcher-game.ts";
import {
  libraryFile,
  selectLibrary,
  type LauncherLibrary,
} from "./launcher-libraries.ts";
import { runProcess } from "./proc.ts";
import { valid } from "./runtime-files.ts";
import { resolveJava } from "./runtime-java.ts";

type BlockReport = Record<
  string,
  {
    properties?: Record<string, string[]>;
    states: { default?: boolean; properties?: Record<string, string> }[];
  }
>;

export async function vanillaJava(
  game: ReturnType<typeof launcherGameInputs>,
  development: boolean,
  signal?: AbortSignal,
) {
  assertVanillaClientPin(game);
  const { java } = await resolveJava(game.launcherRoot, development, false, signal);
  const libraries = game.manifest.libraries as LauncherLibrary[];
  if (!Array.isArray(libraries)) throw Error("INVALID_VERSION_LIBRARIES");
  const files = [game.clientJar];
  for (const lib of libraries) {
    if (!selectLibrary(lib)) continue;
    const artifact = lib.downloads.artifact;
    const file = libraryFile(
      join(game.launcherRoot, "libraries"),
      artifact.path,
    );
    if (!(await valid(file, artifact, signal)))
      throw Error("INVALID_PLAY_LIBRARY: " + artifact.path);
    files.push(file);
  }
  if (files.some((file) => file.includes(delimiter)))
    throw Error("INVALID_CLASSPATH: " + game.launcherRoot);
  return { java, classpath: files.join(delimiter) };
}

// Run only the local vanilla data generator. Its logs and other reports are temporary.
export async function generateBlockReport(
  game: ReturnType<typeof launcherGameInputs>,
  signal?: AbortSignal,
): Promise<BlockReport> {
  const { java, classpath } = await vanillaJava(game, false, signal);
  const dir = await mkdtemp(join(tmpdir(), "minecraft-blocks-"));
  try {
    const result = await runProcess(
      java,
      [
        "-Xmx256m",
        "-XX:+UseSerialGC",
        "-XX:ActiveProcessorCount=2",
        "-Djava.awt.headless=true",
        "-Duser.home=" + dir,
        "-Djava.io.tmpdir=" + dir,
        "-cp",
        classpath,
        "net.minecraft.data.Main",
        "--reports",
        "--output",
        "generated",
      ],
      { cwd: dir, signal },
    );
    if (result.code !== 0)
      throw Error(
        "BLOCK_REPORT: " +
          (result.stderr || result.stdout || "exit " + result.code)
            .trim()
            .slice(-600),
      );
    return JSON.parse(
      await readFile(join(dir, "generated/reports/blocks.json"), "utf8"),
    );
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
