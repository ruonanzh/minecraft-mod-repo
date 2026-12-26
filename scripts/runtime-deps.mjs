import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { readDownloadBody } from "../.pi/lib/download-body.ts";
import { RuntimeIssue } from "../.pi/lib/runtime-diagnostics.ts";
import { downloadWithMirror, safe } from "../.pi/lib/runtime-files.ts";
import { runtimeBuildRoot } from "../.pi/lib/runtime-layout.ts";
import {
  createRuntimeLock,
  loadRuntimeLock,
  readRuntimeLock,
  readRuntimeTargets,
  runtimeArtifactSpecs,
  syncRuntimeHostFields,
  validateRuntimeLock,
} from "../.pi/lib/runtime-pins.ts";
import { openZip } from "../.pi/lib/zip.ts";
import { checkRuntimeAlignment } from "./runtime-alignment.mjs";

const repository = fileURLToPath(new URL("../", import.meta.url));
const hostFile = "mod-repo.json";
const lockFile = "runtime-lock.json";
const sha256Pattern = /^[0-9a-f]{64}$/i;
const targets = {
  play: ["neoforge"],
  gametest: ["mdk", "gradle"],
  client: ["mdk", "gradle", "modlens", "zod"],
};
const commands = {
  check: [],
  update: ["write", "sha256"],
  prefetch: ["platform", "target", "artifact", "cache", "repair"],
};
const help = `node scripts/runtime-deps.mjs [check]
node --use-system-ca scripts/runtime-deps.mjs update [--sha256 ARTIFACT=SHA256] [--write]
node --use-system-ca scripts/runtime-deps.mjs prefetch [--platform PLATFORM] [--target TARGET]
  [--artifact ID] [--cache BOOTSTRAP_DIRECTORY] [--repair]

check is the default. It checks repository files offline without writing.
update uses exact targets from mod-repo.json and previews changes unless --write is set.
Supply --sha256 for an archive with independently checked SHA-256 when no sidecar is available.
prefetch downloads verified archives into the runtime bootstrap cache.
PLATFORM defaults to the current platform. Use win32-x64, darwin-arm64, darwin-x64 or all.
TARGET defaults to all. Use play, gametest, client or all.
Use --artifact more than once to select several IDs.
IDs are neoforge, mdk, gradle, modlens, zod and temurin-PLATFORM. The wrapper is part of mdk.
Use --repair to replace an invalid cached file after verifying its replacement.`;

function readText(file) {
  if (!safe(file)) return null;
  return fs.readFileSync(file, "utf8");
}

function writeManifests(entries) {
  const changed = entries.filter(({ before, after }) => before !== after);
  const staged = changed.map((entry) => ({ ...entry, staged: entry.file + "." + randomUUID() + ".partial" }));
  const written = [];
  try {
    for (const { staged: file, after } of staged)
      fs.writeFileSync(file, after, { flag: "wx" });
    for (const { file, before } of entries)
      assert(readText(file) === before, "Runtime dependency files changed. Run update again.");
    for (const entry of staged) {
      fs.renameSync(entry.staged, entry.file);
      written.push(entry);
    }
  } catch (error) {
    for (const { file, before, after, staged: rollback } of written.reverse()) {
      if (readText(file) !== after) continue;
      if (before === null) fs.unlinkSync(file);
      else {
        fs.writeFileSync(rollback, before, { flag: "wx" });
        fs.renameSync(rollback, file);
      }
    }
    throw error;
  } finally {
    for (const { staged: file } of staged) fs.rmSync(file, { force: true });
  }
}

async function fetchMetadata(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok || (response.url && !response.url.startsWith("https:"))) {
      await response.body?.cancel().catch(() => {});
      throw Error("HTTP " + response.status);
    }
    return (await readDownloadBody(response, 128 * 1024)).toString("utf8");
  } catch (error) {
    throw Error(`Cannot read release metadata at ${url} (${error.message}). Check the source before retrying.`, { cause: error });
  }
}

async function publishedDigest(id, spec, versions) {
  if (id === "modlens" || id === "zod") {
    const name = id === "modlens" ? "@creeperhost/modlens-mcp" : "zod";
    const version = id === "modlens" ? versions.modLens : versions.zod;
    const url = `https://registry.npmjs.org/${encodeURIComponent(name)}/${version}`;
    const metadata = JSON.parse(await fetchMetadata(url));
    const integrity = /^sha512-([A-Za-z0-9+/]{86}==)$/.exec(metadata.dist?.integrity ?? "")?.[1];
    assert(
      metadata.name === name && metadata.version === version &&
        metadata.dist?.tarball === spec.url && integrity,
      "Invalid release integrity metadata at " + url,
    );
    return { sha512: Buffer.from(integrity, "base64").toString("hex") };
  }
  const url = spec.url + (id.startsWith("temurin-") ? ".sha256.txt" : ".sha256");
  const [sha256, name, ...extra] = (await fetchMetadata(url)).trim().split(/\s+/);
  assert(
    sha256Pattern.test(sha256) && !extra.length && (!name || name.replace(/^\*/, "") === spec.name),
    "Invalid release checksum at " + url,
  );
  return { sha256: sha256.toLowerCase() };
}

function wrapperCheck(file, entry) {
  const zip = openZip(file);
  const wrapper = zip.read(entry);
  const prefix = entry.split("/")[0];
  for (const path of ["gradlew", "gradlew.bat", "TEMPLATE_LICENSE.txt"])
    zip.read(`${prefix}/${path}`);
  return { size: wrapper.length, sha256: createHash("sha256").update(wrapper).digest("hex") };
}

function expectedDigests(args, specs) {
  const expected = new Map();
  for (const arg of args) {
    const [id, hash, ...extra] = arg.split("=");
    assert(
      Object.hasOwn(specs, id) && id !== "wrapper" && !extra.length &&
        sha256Pattern.test(hash) && !expected.has(id),
      "Use --sha256 ARTIFACT=SHA256 once per archive ID.",
    );
    expected.set(id, hash.toLowerCase());
  }
  return expected;
}

function reportChanges(previous, candidate, config, synced, report) {
  for (const [field, value] of Object.entries(candidate.targets)) {
    if (previous?.targets[field] !== value)
      report(`${field} ${previous?.targets[field] ?? "(missing)"} -> ${value}`);
  }
  for (const [id, artifact] of Object.entries(candidate.artifacts)) {
    const prior = previous?.artifacts[id];
    if (prior?.url === artifact.url && prior?.sha256 === artifact.sha256 && prior?.size === artifact.size) continue;
    report(`${id} ${prior ? `${prior.url} (${prior.size} bytes, ${prior.sha256}) -> ` : ""}${artifact.url} (${artifact.size} bytes, ${artifact.sha256})`);
  }
  const fields = (manifest) => ({
    "runtime.installerSha256": manifest.runtime.installerSha256,
    "compile.gradleDistributionSha256": manifest.compile.gradleDistributionSha256,
    "compile.wrapperJarSha256": manifest.compile.wrapperJarSha256,
    "compile.mdk.archiveSha256": manifest.compile.mdk.archiveSha256,
  });
  const before = fields(config);
  for (const [field, value] of Object.entries(fields(synced))) {
    if (before[field] !== value) report(`${field} ${before[field] ?? "(missing)"} -> ${value}`);
  }
}

async function update(root, args, report) {
  const host = join(root, hostFile);
  const lock = join(root, lockFile);
  const configBefore = readText(host);
  const lockBefore = readText(lock);
  const versions = readRuntimeTargets(root);
  checkRuntimeAlignment(root, versions);
  const config = JSON.parse(configBefore);
  let previous;
  try {
    previous = readRuntimeLock(root);
  } catch (error) {
    if (error.code !== "RUNTIME_LOCK_INVALID") throw error;
    report("The previous dependency lock is missing or invalid. Release verification is required.");
  }
  const specs = runtimeArtifactSpecs(versions);
  const expected = expectedDigests(args.sha256 ?? [], specs);
  const unchanged = (id, spec) => previous?.artifacts[id]?.url === spec.url;
  if (!unchanged("mdk", specs.mdk) && !expected.has("mdk"))
    throw Error("Supply --sha256 mdk=<independently_checked_digest> for " + specs.mdk.url);
  const checks = {};
  let staging;
  try {
    for (const [id, spec] of Object.entries(specs)) {
      if (checks[id]) continue;
      if (unchanged(id, spec)) {
        checks[id] = previous.artifacts[id];
        assert(
          !expected.has(id) || expected.get(id) === checks[id].sha256,
          "The digest for " + id + " conflicts with the lock for this exact release.",
        );
        continue;
      }
      const evidence = expected.has(id) ? { sha256: expected.get(id) } : await publishedDigest(id, spec, versions);
      staging ??= fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "minecraft-runtime-deps-")));
      const file = join(staging, spec.name);
      try {
        checks[id] = await downloadWithMirror(file, { ...spec, ...evidence });
        if (id === "mdk") checks.wrapper = wrapperCheck(file, specs.wrapper.entry);
      } catch (error) {
        throw Error(`${spec.url}\n${describeError(error)}`, { cause: error });
      }
    }
  } finally {
    if (staging) fs.rmSync(staging, { recursive: true, force: true });
  }
  const candidate = createRuntimeLock(versions, checks);
  const synced = syncRuntimeHostFields(config, candidate);
  validateRuntimeLock(synced, candidate);
  const entries = [
    { file: lock, before: lockBefore, after: JSON.stringify(candidate, null, 2) + "\n" },
    { file: host, before: configBefore, after: JSON.stringify(synced, null, 2) + "\n" },
  ];
  if (entries.every(({ before, after }) => before === after)) {
    report("Runtime dependency files are up to date.");
    return;
  }
  reportChanges(previous, candidate, config, synced, report);
  if (args.write) {
    writeManifests(entries);
    report("Updated runtime dependency files.");
  } else report("Preview only. Run update again with --write to apply this change.");
}

async function prefetch(root, args, report) {
  const lock = loadRuntimeLock(root);
  const target = args.target ?? "all";
  const platform = args.platform ?? process.platform + "-" + process.arch;
  assert(args.cache !== "", "Use a directory path with --cache.");
  const platformIds = Object.keys(lock.artifacts).filter((id) => id.startsWith("temurin-"));
  assert(platform === "all" || platformIds.includes("temurin-" + platform),
    "Select a supported --platform or use --platform all.");
  assert(target === "all" || Object.hasOwn(targets, target), "Unknown prefetch target " + target);
  const ids = new Set(args.artifact?.map((id) => id === "wrapper" ? "mdk" : id));
  const wanted = target === "all" ? new Set(Object.values(targets).flat()) : new Set(targets[target]);
  for (const id of platformIds)
    if (platform === "all" || id === "temurin-" + platform) wanted.add(id);
  for (const id of ids) assert(wanted.has(id), `Artifact ${id} is not available for ${target} on ${platform}.`);
  const cache = args.cache === undefined
    ? join(runtimeBuildRoot(lock.targets), "bootstrap")
    : resolve(args.cache);
  for (const [id, pin] of Object.entries(lock.artifacts)) {
    if (!wanted.has(id) || (ids.size && !ids.has(id))) continue;
    const file = join(cache, pin.name);
    try {
      await downloadWithMirror(file, pin, undefined, pin.name, { replaceInvalid: !!args.repair });
      if (id === "mdk") {
        const { size, sha256 } = wrapperCheck(file, lock.artifacts.wrapper.entry);
        assert(size === lock.artifacts.wrapper.size && sha256 === lock.artifacts.wrapper.sha256,
          "The Wrapper JAR inside this MDK does not match the lock.");
      }
    } catch (error) {
      throw Error(`${pin.url} -> ${file}\n${describeError(error)}`, { cause: error });
    }
    report("Verified " + file);
  }
}

function describeError(error) {
  return error instanceof RuntimeIssue
    ? `${error.code} ${error.component}. ${error.diagnostic} ${error.next}`
    : error.message;
}

export async function runRuntimeDeps(argv, { root = repository, report = console.log } = {}) {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      help: { type: "boolean" },
      write: { type: "boolean" },
      sha256: { type: "string", multiple: true },
      platform: { type: "string" },
      target: { type: "string" },
      artifact: { type: "string", multiple: true },
      cache: { type: "string" },
      repair: { type: "boolean" },
    },
  });
  const [command = "check", ...rest] = positionals;
  if (values.help) {
    report(help);
    return;
  }
  assert(Object.hasOwn(commands, command) && !rest.length, "Use check, update or prefetch. See --help.");
  for (const flag of Object.keys(values))
    assert(commands[command].includes(flag), `--${flag} cannot be used with ${command}.`);
  if (command === "update") return update(root, values, report);
  if (command === "prefetch") return prefetch(root, values, report);
  const lock = loadRuntimeLock(root);
  checkRuntimeAlignment(root, lock.targets);
  report("Runtime dependency files agree.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runRuntimeDeps(process.argv.slice(2)).catch((error) => {
    console.error(describeError(error));
    process.exitCode = 1;
  });
}
