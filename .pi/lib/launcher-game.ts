import fs from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { safe, valid, type Pin } from "./runtime-files.ts";

const minecraft = "1.21.1";
const sha1 = /^[a-f0-9]{40}$/;
type ContentPin = { size: number; sha1: string };
const clientPin = {
  size: 26836906,
  sha1: "30c73b1c5da787909b2f73340419fdf13b9def88",
};
const developmentDownloads = {
  server: {
    size: 51627615,
    sha1: "59353fb40c36d304f2035d51e7d6e6baa98dc05c",
    extension: "jar",
  },
  client_mappings: {
    size: 9598610,
    sha1: "2244b6f072256667bcd9a73df124d6c58de77992",
    extension: "txt",
  },
  server_mappings: {
    size: 7456063,
    sha1: "03f8985492bda0afc0898465341eb0acef35f570",
    extension: "txt",
  },
};
// NFRT's FilenameUtil retains two short suffixes from the launcher JAR name.
const cachedClientFile = `minecraft_${minecraft}_client.1.jar`;
const cachedVersionManifest = `minecraft_${minecraft}_version_manifest.json`;
const cachedDownload = (name: keyof typeof developmentDownloads) =>
  `minecraft_${minecraft}_${name}.${developmentDownloads[name].extension}`;
const binaryPatcher = {
  file: "net/neoforged/installertools/binarypatcher/2.1.2/binarypatcher-2.1.2-fatjar.jar",
  size: 624217,
  sha256: "9d73d565b775c8ec9da83da6d2a25454c7aad95eba22f64def9261f214cc49ba",
};

export class LauncherGameIssue extends Error {
  file: string;
  reason: "missing" | "mismatch";

  constructor(file: string, reason: "missing" | "mismatch") {
    super("VANILLA_REQUIRED");
    this.file = file;
    this.reason = reason;
  }
}

function reject(file: string): never {
  throw new LauncherGameIssue(file, safe(file) ? "mismatch" : "missing");
}

function jsonBytes(file: string, limit: number) {
  const stats = safe(file);
  if (!stats?.isFile() || stats.size > limit) reject(file);
  return fs.readFileSync(file);
}

function parse(file: string, bytes: Buffer) {
  try {
    return JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, ""));
  } catch {
    return reject(file);
  }
}

function matches(pin: ContentPin, data: unknown) {
  const actual = data as Partial<ContentPin> | undefined;
  return actual?.size === pin.size && actual?.sha1 === pin.sha1;
}

export async function checkLauncherGameFiles(
  launcherRoot: string,
  signal?: AbortSignal,
  expectedClient: ContentPin = clientPin,
) {
  signal?.throwIfAborted();
  const version = join(launcherRoot, "versions", minecraft, minecraft);
  const versionManifest = version + ".json";
  const versionBytes = jsonBytes(versionManifest, 1024 * 1024);
  const manifest = parse(versionManifest, versionBytes);
  if (
    manifest?.id !== minecraft ||
    manifest.inheritsFrom !== undefined ||
    (manifest.jar !== undefined && manifest.jar !== minecraft) ||
    !matches(expectedClient, manifest.downloads?.client) ||
    manifest.downloads?.client_mappings?.sha1 !==
      developmentDownloads.client_mappings.sha1 ||
    !Array.isArray(manifest.libraries) ||
    typeof manifest.assetIndex?.id !== "string" ||
    !/^\d{1,10}$/.test(manifest.assetIndex.id) ||
    typeof manifest.assetIndex.sha1 !== "string" ||
    !sha1.test(manifest.assetIndex.sha1) ||
    !Number.isSafeInteger(manifest.assetIndex.size) ||
    manifest.assetIndex.size < 1 ||
    manifest.assetIndex.size > 8 * 1024 * 1024
  )
    reject(versionManifest);

  const clientJar = version + ".jar";
  if (!(await valid(clientJar, { url: "", ...expectedClient }, signal)))
    reject(clientJar);
  const assetsRoot = join(launcherRoot, "assets");
  const index = manifest.assetIndex as ContentPin & { id: string };
  const assetIndex = join(assetsRoot, "indexes", index.id + ".json");
  const indexBytes = jsonBytes(assetIndex, index.size);
  const assetIndexSha1 = createHash("sha1").update(indexBytes).digest("hex");
  if (indexBytes.length !== index.size || assetIndexSha1 !== index.sha1)
    reject(assetIndex);
  const objects = parse(assetIndex, indexBytes)?.objects;
  if (!objects || typeof objects !== "object" || Array.isArray(objects))
    reject(assetIndex);
  const pins = new Map<string, Pin>();
  for (const item of Object.values(objects)) {
    const data = item as { hash?: string; size?: number } | undefined;
    if (
      typeof data?.hash !== "string" ||
      !sha1.test(data.hash) ||
      typeof data.size !== "number" ||
      !Number.isSafeInteger(data.size) ||
      data.size < 0
    )
      reject(assetIndex);
    const previous = pins.get(data.hash);
    if (previous && previous.size !== data.size) reject(assetIndex);
    pins.set(data.hash, { url: "", size: data.size, sha1: data.hash });
  }
  if (!pins.size) reject(assetIndex);
  const queue = [...pins.values()];
  let cursor = 0;
  let failed = false;
  const checks = await Promise.allSettled(
    Array.from({ length: 8 }, async () => {
      try {
        while (!failed && cursor < queue.length) {
          const pin = queue[cursor++];
          const hash = pin.sha1!;
          const file = join(assetsRoot, "objects", hash.slice(0, 2), hash);
          if (!(await valid(file, pin, signal))) reject(file);
        }
      } catch (error) {
        failed = true;
        throw error;
      }
    }),
  );
  for (const result of checks)
    if (result.status === "rejected") throw result.reason;

  return {
    launcherRoot,
    versionManifest,
    clientJar,
    assetsRoot,
    assetIndex,
    indexId: index.id,
    versionSha1: createHash("sha1").update(versionBytes).digest("hex"),
    clientSha1: expectedClient.sha1,
    assetIndexSha1,
    manifest,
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

type LauncherGame = Awaited<ReturnType<typeof checkLauncherGameFiles>>;

function localManifest(game: LauncherGame) {
  const downloads = Object.fromEntries(
    Object.entries(developmentDownloads).map(([name, pin]) => {
      const label = name.replace(/_mappings$/, "");
      return [
        name,
        {
          size: pin.size,
          sha1: pin.sha1,
          url: `https://piston-data.mojang.com/v1/objects/${pin.sha1}/${label}.${pin.extension}`,
        },
      ];
    }),
  );
  return JSON.stringify({
    ...game.manifest,
    downloads: {
      ...downloads,
      client: {
        ...game.manifest.downloads.client,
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
  const client = { ...game.manifest.downloads.client, url: "" };
  if (!(await valid(game.clientJar, client, signal))) reject(game.clientJar);
  if (
    !(await valid(
      game.assetIndex,
      { ...game.manifest.assetIndex, url: "" },
      signal,
    ))
  )
    reject(game.assetIndex);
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
  return {
    PI_NFRT_HOME: home,
    PI_NFRT_LAUNCHER_ARGS: "@" + args,
    PI_NFRT_ASSETS_ROOT: game.assetsRoot,
    PI_NFRT_ASSET_INDEX: game.indexId,
  };
}
