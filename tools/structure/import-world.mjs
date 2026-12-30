import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { gzipSync, inflateSync } from "node:zlib";
import { safe } from "../../.pi/lib/runtime-files.ts";
import { assertGameBinding, checkGamePaths } from "../../.pi/lib/game-paths.ts";
import { resolveJava } from "../../.pi/lib/runtime-java.ts";
import { runProcess } from "../../.pi/lib/proc.ts";
import { NbtFile } from "../../vendor/structure/lodestone.mjs";
import { readLevel } from "./anvil.mjs";

// The recipe writer supports gzip, zlib and raw NBT. Minecraft expects gzip.
export function gameTemplate(bytes) {
  if (bytes[0] === 31 && bytes[1] === 139) return bytes;
  return gzipSync(bytes[0] === 10 ? bytes : inflateSync(bytes));
}

export async function worldSource(binding, id) {
  const match = /^(launcher|instance)\/([^\/\\:\0]+)$/u.exec(id);
  if (!match || /^\.+$/.test(match[2]))
    throw Error("WORLD_ID: Invalid world ID.");
  const saves = join(
    match[1] === "launcher" ? binding.launcherRoot : binding.gameDir,
    "saves",
  );
  const path = join(saves, match[2]);
  if (
    !safe(path)?.isDirectory() ||
    !(await readdir(saves)).includes(match[2]) ||
    !safe(join(path, "level.dat"))?.isFile()
  )
    throw Error("WORLD_MISSING: Cannot find the selected world.");
  return path;
}

export async function copyWorld(java, source, copy, signal) {
  const result = await runProcess(
    java,
    [
      "-XX:-UsePerfData",
      join(import.meta.dirname, "CopyWorld.java"),
      source,
      copy,
    ],
    { cwd: dirname(copy), signal, timeoutMs: 900000 },
  );
  if (result.code) {
    if (result.stderr.includes("WORLD_BUSY"))
      throw Error("WORLD_BUSY: Minecraft has the world open.");
    if (result.stderr.includes("WORLD_LINK"))
      throw Error("WORLD_LINK: The world has linked or special files.");
    throw Error(
      "WORLD_COPY: Cannot copy the world. " +
        result.stderr.split("\n")[0].slice(0, 250),
    );
  }
}

export async function checkPlayer(before, copy) {
  const a = NbtFile.read(before).root.getCompound("Data");
  const b = NbtFile.read(
    await readFile(join(copy, "level.dat")),
  ).root.getCompound("Data");
  for (const key of ["Player", "GameRules"]) {
    if (
      a.has(key) !== b.has(key) ||
      (a.has(key) && !a.get(key).equals(b.get(key)))
    )
      throw Error("PLAYER_CHANGED: The game changed " + key + " in the copy.");
  }
}

export async function publish(copy, destination) {
  if (safe(destination))
    throw Error("WORLD_EXISTS: The destination already exists.");
  await rename(copy, destination);
}

async function place({ cwd, folder, card, binding, project }) {
  const { readSiteCard, inspectSite, verifySite } =
    await import("./import-site.mjs");
  const { runImport } = await import("../client-check/import.mjs");
  const html = await readFile(card, "utf8");
  const site = readSiteCard(html);
  const { world, dimension, at, rotation } = site;
  const source = await worldSource(binding, world);
  const { java } = await resolveJava(binding.launcherRoot, true, false);
  const copy = join(folder, "saves", "Copy");
  await mkdir(dirname(copy));
  await copyWorld(java, source, copy);
  const level = join(copy, "level.dat");
  const { name: title, dataVersion } = await readLevel(level);
  if (dataVersion !== 3955)
    throw Error("WORLD_VERSION: Expected Minecraft Java Edition 1.21.1.");
  const subdir = { overworld: "", the_nether: "DIM-1", the_end: "DIM1" }[
    dimension
  ];
  if (typeof subdir !== "string")
    throw Error("WORLD_DIMENSION: Unknown dimension.");
  const region = join(copy, subdir, "region");
  const { stats } = await inspectSite(site, region);
  const before = await readFile(level);
  const previous = NbtFile.read(before)
    .root.getCompound("fml")
    .getList("LoadingModList")
    .toSimplifiedJson()
    .map((m) => m.ModId)
    .filter(
      (id) =>
        id && !["minecraft", "neoforge", "pi_structure_import"].includes(id),
    );
  const saves = join(binding.gameDir, "saves");
  safe(saves);
  let suffix = "",
    destination;
  for (let n = 2; ; n++) {
    destination = join(saves, basename(source) + "-" + project + suffix);
    if (!safe(destination)) break;
    suffix = "-" + n;
  }
  const name = (title.trim() || basename(source)) + " - " + project + suffix;
  await writeFile(join(folder, "structure.nbt"), gameTemplate(site.nbt), {
    flag: "wx",
  });
  await runImport({ cwd, folder, at, rotation, dimension, name });
  await checkPlayer(before, copy);
  if ((await readLevel(level)).name !== name)
    throw Error("WORLD_NAME: The new level name did not persist.");
  const result = await verifySite(site, region);
  if (!safe(card)?.isFile() || html !== (await readFile(card, "utf8")))
    throw Error("SITE_CHANGED: The card changed during import.");
  assertGameBinding(cwd, binding);
  await rm(join(copy, "session.lock"), { force: true });
  await mkdir(saves, { recursive: true });
  await publish(copy, destination);
  return {
    source: world,
    world: "instance/" + basename(destination),
    name,
    destination,
    at,
    rotation,
    dimension,
    replaced: stats.replaced,
    filled: stats.filled,
    blockEntities: stats.containers,
    previousMods: previous.slice(0, 20),
    ...result,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  try {
    const [folder, card, project] = process.argv.slice(2);
    const cwd = process.cwd(),
      binding = checkGamePaths(cwd);
    if (
      binding.phase !== "actual" ||
      dirname(folder) !== binding.gameDir ||
      !basename(folder).startsWith(".pi-import-") ||
      !safe(folder)?.isDirectory() ||
      !/^[^/\\:]+$/.test(project) ||
      project === "." ||
      project === ".."
    )
      throw Error(
        "WORLD_TARGET: Use a new staging directory in the selected instance.",
      );
    console.log(
      JSON.stringify(await place({ cwd, folder, card, binding, project })),
    );
  } catch (error) {
    console.log(
      JSON.stringify({ error: String(error.message || error).slice(0, 600) }),
    );
  }
}
