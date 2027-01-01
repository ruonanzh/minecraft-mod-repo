import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { replaceArt } from "./art.ts";
import { vanillaJava } from "./block-report.ts";
import { checkGamePathsWithVersion } from "./game-paths.ts";
import {
  buildNeoFormArtifacts,
  developmentDownload,
  launcherGameInputs,
} from "./launcher-game.ts";
import { runProcess, serialize } from "./proc.ts";
import { runtimeCompatibility } from "./runtime-compatibility.ts";
import { safe, valid } from "./runtime-files.ts";
import { layout } from "./runtime-java.ts";
import { runtimeRoot } from "./runtime-layout.ts";
import { readRuntimeTargets } from "./runtime-pins.ts";

// Layer ID -> [part path, cube index, vertices]. Four vertices per face.
// Each vertex contains model pixels XYZ, normalized UV and the transformed normal.
export type EntityLayers = Record<string, [string, number, number[][]][]>;
export type EntityBone = {
  path: string;
  parent: string | null;
  name: string;
  pivot: [number, number, number];
  rotation: [number, number, number];
  cubes: number;
};
type LayerData = { layers: EntityLayers; bones: Record<string, EntityBone[]> };
type Game = ReturnType<typeof launcherGameInputs>;

async function mappings(game: Game, signal?: AbortSignal) {
  const { bootstrap, gradleHome } = layout();
  const { minecraft, neoforge } = readRuntimeTargets();
  const { neoFormVersion: version } = runtimeCompatibility(
    minecraft,
    neoforge,
  ).neoForge;
  const library = `libraries/net/minecraft/client/${version}/client-${version}-mappings.txt`;
  const pin = developmentDownload("client_mappings");
  for (const file of [
    buildNeoFormArtifacts(game, gradleHome)[2],
    join(game.launcherRoot, library),
    join(bootstrap, "cache", library),
  ]) {
    if (await valid(file, pin, signal)) return file;
  }
  throw Error("ENTITY_MAPPINGS_MISSING");
}

async function extract(game: Game, signal?: AbortSignal) {
  const { java, classpath } = await vanillaJava(game, true, signal);
  const names = await mappings(game, signal);
  const source = fileURLToPath(
    new URL("../../tools/entity-model/EntityLayers.java", import.meta.url),
  );
  const dir = await mkdtemp(join(tmpdir(), "minecraft-layers-"));
  try {
    const result = await runProcess(
      java,
      [
        "-Xmx256m",
        "-XX:+UseSerialGC",
        "-XX:ActiveProcessorCount=2",
        "-Djava.awt.headless=true",
        "-Duser.language=en",
        "-Duser.home=" + dir,
        "-Djava.io.tmpdir=" + dir,
        "-cp",
        classpath,
        source,
        names,
      ],
      { cwd: dir, signal },
    );
    if (result.code !== 0) {
      const reason = result.stderr || result.stdout || "exit " + result.code;
      throw Error("ENTITY_LAYERS: " + reason.trim().slice(-600));
    }
    return await readFile(join(dir, "layers.json"), "utf8");
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

function complete(layer: EntityLayers[string]) {
  return (
    Array.isArray(layer) &&
    layer.length > 0 &&
    layer.every(
      (cube) =>
        typeof cube?.[0] === "string" &&
        Array.isArray(cube[2]) &&
        cube[2].length > 0 &&
        cube[2].length % 4 === 0 &&
        cube[2].every((v) => Array.isArray(v) && v.length === 8),
    )
  );
}

async function load(
  workspace: string,
  needBones: boolean,
  signal?: AbortSignal,
): Promise<LayerData> {
  signal?.throwIfAborted();
  const { binding, launcherVersion } = checkGamePathsWithVersion(workspace);
  const game = launcherGameInputs(binding.launcherRoot, launcherVersion);
  const file = join(runtimeRoot(), "entity-layers", game.clientSha1 + ".json");
  return serialize(file, async () => {
    signal?.throwIfAborted();
    if (safe(file)?.isFile()) {
      try {
        const raw = JSON.parse(await readFile(file, "utf8"));
        // Keep a geometry-only cache usable offline until a bone lookup upgrades it.
        const data: LayerData = raw?.layers ? raw : { layers: raw, bones: {} };
        const keys = Object.keys(data.layers ?? {});
        const ready = (key: string) => {
          const bones = data.bones?.[key];
          return (
            complete(data.layers[key]) &&
            (!needBones || (Array.isArray(bones) && bones.length > 0))
          );
        };
        if (keys.length && keys.every(ready)) return data;
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }
    const json = await extract(game, signal);
    const data: LayerData = JSON.parse(json);
    if (!Object.keys(data.layers).length)
      throw Error("ENTITY_LAYERS: Empty model list.");
    signal?.throwIfAborted();
    await replaceArt(file, json);
    return data;
  });
}

export async function entityLayers(workspace: string, signal?: AbortSignal) {
  return (await load(workspace, false, signal)).layers;
}

export function entityLayerData(workspace: string, signal?: AbortSignal) {
  return load(workspace, true, signal);
}
