import fs from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PathIssue, type LauncherVersion } from "./game-paths.ts";
import { runtimeCompatibility } from "./runtime-compatibility.ts";
import { safe, valid } from "./runtime-files.ts";
import { readRuntimeTargets } from "./runtime-pins.ts";

const { minecraft, neoforge } = readRuntimeTargets();
const {
  mojang: { client: clientPin, developmentDownloads },
  neoForge: { binaryPatcher },
} = runtimeCompatibility(minecraft, neoforge);
// NFRT's FilenameUtil retains two short suffixes from the launcher JAR name.
const cachedClientFile = `minecraft_${minecraft}_client.1.jar`;
const cachedVersionManifest = `minecraft_${minecraft}_version_manifest.json`;
const cachedDownload = (name: keyof typeof developmentDownloads) =>
  `minecraft_${minecraft}_${name}.${developmentDownloads[name].extension}`;

export function launcherGameInputs(
  launcherRoot: string,
  version: LauncherVersion,
) {
  const index = version.manifest.assetIndex as
    | { id?: unknown; sha1?: unknown }
    | undefined;
  if (typeof index?.id !== "string" || !/^\d{1,10}$/.test(index.id))
    throw new PathIssue("INVALID_VERSION", version.versionManifest);
  return {
    ...version,
    launcherRoot,
    assetsRoot: join(launcherRoot, "assets"),
    indexId: index.id,
    clientSha1: version.client.sha1,
    assetIndexSha1: typeof index.sha1 === "string" ? index.sha1 : null,
  };
}

function writeOwned(file: string, bytes: string) {
  if (safe(file)?.isFile() && fs.readFileSync(file, "utf8") === bytes) return;
  fs.mkdirSync(dirname(file), { recursive: true });
  const temp = file + "." + randomUUID();
  try {
    fs.writeFileSync(temp, bytes, { flag: "wx" });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

type LauncherGame = ReturnType<typeof launcherGameInputs>;

export function assertVanillaClientPin(version: LauncherVersion) {
  const { size, sha1 } = version.client;
  if (size !== clientPin.size || sha1 !== clientPin.sha1)
    throw new PathIssue("INVALID_CLIENT", version.clientJar);
}

export function assertLauncherClientUnchanged(version: LauncherVersion) {
  const { client, clientJar, clientStat } = version;
  const stat = safe(clientJar);
  if (
    !stat?.isFile() ||
    stat.size !== client.size ||
    stat.mtimeMs !== clientStat.mtimeMs ||
    stat.ctimeMs !== clientStat.ctimeMs
  )
    throw new PathIssue("INVALID_CLIENT", clientJar);
}

export function developmentDownload(
  name: keyof typeof developmentDownloads,
) {
  const { size, sha1, extension } = developmentDownloads[name];
  const label = name.replace(/_mappings$/, "");
  return {
    size,
    sha1,
    url: `https://piston-data.mojang.com/v1/objects/${sha1}/${label}.${extension}`,
  };
}

function localManifest(game: LauncherGame) {
  const downloads = Object.fromEntries(
    (
      Object.keys(developmentDownloads) as (keyof typeof developmentDownloads)[]
    ).map((name) => [name, developmentDownload(name)]),
  );
  return JSON.stringify({
    ...game.manifest,
    downloads: {
      ...downloads,
      client: {
        ...game.client,
        url: pathToFileURL(game.clientJar).href,
      },
    },
  });
}

const cachePrefix = "neoformruntime-launcher-";
export function launcherNeoFormHome(game: LauncherGame, gradleHome: string) {
  // NFRT reads a cached version manifest before its launcher metadata URL.
  // Separate bindings from each other and from the old cache of network URLs.
  const key = createHash("sha256").update(localManifest(game)).digest("hex");
  return resolve(gradleHome, "caches", cachePrefix + key.slice(0, 24));
}

export function gameTestNeoFormArtifacts(
  game: LauncherGame,
  gradleHome: string,
) {
  const artifacts = join(launcherNeoFormHome(game, gradleHome), "artifacts");
  return [
    cachedClientFile,
    cachedVersionManifest,
    cachedDownload("client_mappings"),
    cachedDownload("server"),
    binaryPatcher.file,
  ].map((file) => join(artifacts, file));
}

async function reuseDevelopmentDownloads(home: string, signal?: AbortSignal) {
  const caches = dirname(home);
  const legacy = join(caches, "neoformruntime");
  const backups = [
    legacy,
    ...fs
      .readdirSync(caches)
      .filter((name) => name.startsWith(cachePrefix))
      .map((name) => join(caches, name)),
  ].filter((dir) => dir !== home);
  const inputs = [
    binaryPatcher,
    ...Object.keys(developmentDownloads).map((key) => {
      const name = key as keyof typeof developmentDownloads;
      return { ...developmentDownloads[name], file: cachedDownload(name) };
    }),
  ];
  for (const { file, ...pin } of inputs) {
    const destination = join(home, "artifacts", file);
    if (safe(destination)) continue;
    for (const source of backups) {
      const candidate = join(source, "artifacts", file);
      if (!fs.existsSync(candidate)) continue;
      if (!(await valid(candidate, { ...pin, url: "" }, signal))) continue;
      fs.mkdirSync(dirname(destination), { recursive: true });
      try {
        fs.linkSync(candidate, destination);
      } catch (error) {
        // The source may be cleaned or another Gradle invocation may populate
        // the destination while checking. NeoForm can still fetch this input.
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") continue;
      }
      break;
    }
  }
}

export async function configureLauncherGradle(
  game: LauncherGame,
  gradleHome: string,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const client = { ...game.client, url: "" };
  assertLauncherClientUnchanged(game);
  safe(game.assetsRoot);
  const home = launcherNeoFormHome(game, gradleHome);
  const manifest = localManifest(game);
  const cachedClient = join(home, "artifacts", cachedClientFile);
  if (safe(cachedClient) && !(await valid(cachedClient, client, signal))) {
    fs.rmSync(cachedClient, { force: true });
  }
  const inputs = join(home, "launcher-inputs");
  const version = join(inputs, "versions", minecraft, minecraft + ".json");
  const launcher = join(inputs, "manifest.json");
  const args = join(inputs, "runtime.args");
  writeOwned(version, manifest);
  writeOwned(
    launcher,
    JSON.stringify({
      versions: [
        { id: minecraft, type: "release", url: pathToFileURL(version).href },
      ],
    }),
  );
  writeOwned(join(home, "artifacts", cachedVersionManifest), manifest);
  // ModDevGradle 2.0.150 exposes launcherManifestUrl as one CLI argument.
  // NeoForm 2.0.31 uses picocli argument files and checks --launcher-dir before
  // discovered launchers. Both inputs select the same private version manifest.
  writeOwned(
    args,
    `${pathToFileURL(launcher).href}\n--launcher-dir=${JSON.stringify(inputs)}\n`,
  );
  await reuseDevelopmentDownloads(home, signal);
  // Forward asset metadata only. Keep the init script's original bytes,
  // including its outdated comment, so existing GameTest records stay valid.
  return {
    PI_NFRT_HOME: home,
    PI_NFRT_LAUNCHER_ARGS: "@" + args,
    PI_NFRT_ASSETS_ROOT: game.assetsRoot,
    PI_NFRT_ASSET_INDEX: game.indexId,
  };
}
