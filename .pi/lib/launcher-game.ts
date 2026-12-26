import fs from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PathIssue, type LauncherVersion } from "./game-paths.ts";
import { runtimeCompatibility } from "./runtime-compatibility.ts";
import { safe, valid, type Pin } from "./runtime-files.ts";
import { loadRuntimeLock, readRuntimeTargets } from "./runtime-pins.ts";
import { openZip } from "./zip.ts";
import type { RuntimeReport } from "./runtime-report.ts";

const { minecraft, neoforge } = readRuntimeTargets();
const {
  mojang: { client: clientPin, developmentDownloads },
  neoForge: { binaryPatcher, neoFormVersion, versionManifestSha256, universal },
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
    { id?: unknown; sha1?: unknown } | undefined;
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

export function developmentDownload(name: keyof typeof developmentDownloads) {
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

export function buildNeoFormArtifacts(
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

// Copy optional inputs into a private directory. A missing, redirected or
// invalid candidate must not prevent the normal upstream download.
async function copyLibrary(
  roots: string[],
  relativePath: string,
  destination: string,
  pin: Pin,
  signal?: AbortSignal,
) {
  for (const root of roots) {
    signal?.throwIfAborted();
    const file = join(root, "libraries", relativePath);
    let temp: string | undefined;
    try {
      const stat = safe(file);
      if (!stat?.isFile() || stat.size !== pin.size) continue;
      safe(destination);
      fs.mkdirSync(dirname(destination), { recursive: true });
      temp = destination + "." + randomUUID();
      await fs.promises.copyFile(file, temp, fs.constants.COPYFILE_EXCL);
      if (!(await valid(temp, pin, signal))) continue;
      // Publish only a complete copy. The source can be on a different volume.
      fs.linkSync(temp, destination);
      return root;
    } catch {
      signal?.throwIfAborted();
    } finally {
      if (temp) fs.rmSync(temp, { force: true });
    }
  }
  return false;
}

// Only offer archives named by the launcher or the pinned installer. Gradle
// still selects the repository and checks its remote checksum before reuse.
export async function stageGradleLibraries(
  game: LauncherGame,
  bootstrap: string,
  repo: string,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const { artifacts, targets } = loadRuntimeLock();
  const candidates = new Map<string, Pin>();
  function collect(libraries: unknown) {
    if (!Array.isArray(libraries)) return;
    for (const lib of libraries) {
      const pin = lib?.downloads?.artifact;
      if (
        typeof pin?.path === "string" &&
        /^(?:[A-Za-z0-9_+-][A-Za-z0-9_.+-]*\/){3,}[A-Za-z0-9_+-][A-Za-z0-9_.+-]*\.(jar|zip)$/.test(
          pin.path,
        ) &&
        Number.isSafeInteger(pin.size) &&
        pin.size > 0 &&
        typeof pin.sha1 === "string" &&
        /^[a-f0-9]{40}$/.test(pin.sha1)
      )
        candidates.set(pin.path, { size: pin.size, sha1: pin.sha1, url: "" });
    }
  }
  collect(game.manifest.libraries);
  const installer = join(bootstrap, artifacts.neoforge.name);
  const id = "neoforge-" + targets.neoforge;
  try {
    if (await valid(installer, artifacts.neoforge, signal)) {
      const archive = openZip(installer);
      for (const file of ["install_profile.json", "version.json"])
        collect(JSON.parse(archive.read(file).toString("utf8")).libraries);
    } else {
      const file = join(game.launcherRoot, "versions", id, id + ".json");
      const stat = safe(file);
      if (stat?.isFile() && stat.size <= 1024 * 1024) {
        const bytes = fs.readFileSync(file);
        if (
          createHash("sha256").update(bytes).digest("hex") ===
          versionManifestSha256
        ) {
          collect(JSON.parse(bytes.toString("utf8")).libraries);
          candidates.set(
            `net/neoforged/neoforge/${targets.neoforge}/${id}-universal.jar`,
            { ...universal, url: "" },
          );
        }
      }
    }
  } catch {
    // Gradle can still use its configured repositories if no local candidate is available.
    signal?.throwIfAborted();
  }
  const roots = [game.launcherRoot, join(bootstrap, "cache")];
  let staged = false;
  for (const [path, pin] of candidates) {
    if (await copyLibrary(roots, path, join(repo, path), pin, signal))
      staged = true;
  }
  return staged ? ["-Dmaven.repo.local=" + repo] : [];
}

async function reuseDevelopmentDownloads(
  home: string,
  game: LauncherGame,
  signal?: AbortSignal,
  report?: RuntimeReport,
) {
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
  const playSources = [
    game.launcherRoot,
    join(dirname(dirname(caches)), "bootstrap", "cache"),
  ];
  for (const { file, ...pin } of inputs) {
    const destination = join(home, "artifacts", file);
    const label = file === binaryPatcher.file ? "Binary patcher"
      : file === cachedDownload("client_mappings") ? "Client mappings"
      : file === cachedDownload("server") ? "Minecraft server JAR" : undefined;
    if (safe(destination)) {
      if (report && label && await valid(destination, { ...pin, url: "" }, signal))
        report.record(label, "neoform");
      continue;
    }
    const library =
      file === binaryPatcher.file
        ? file
        : file === cachedDownload("client_mappings")
          ? `net/minecraft/client/${neoFormVersion}/client-${neoFormVersion}-mappings.txt`
          : undefined;
    const from = library && await copyLibrary(
      playSources, library, destination, { ...pin, url: "" }, signal,
    );
    if (from) {
      if (label) report?.record(label, from === game.launcherRoot ? "launcher" : "play");
      continue;
    }
    for (const source of backups) {
      const candidate = join(source, "artifacts", file);
      if (!fs.existsSync(candidate)) continue;
      if (!(await valid(candidate, { ...pin, url: "" }, signal))) continue;
      fs.mkdirSync(dirname(destination), { recursive: true });
      try {
        fs.linkSync(candidate, destination);
        if (label) report?.record(label, "neoform");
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
  report?: RuntimeReport,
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
  await reuseDevelopmentDownloads(home, game, signal, report);
  // Forward asset metadata only. Keep the init script's original bytes,
  // including its outdated comment, so existing build records stay valid.
  return {
    PI_NFRT_HOME: home,
    PI_NFRT_LAUNCHER_ARGS: "@" + args,
    PI_NFRT_ASSETS_ROOT: game.assetsRoot,
    PI_NFRT_ASSET_INDEX: game.indexId,
  };
}
