import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { MAX_RUNTIME_BYTES } from "./runtime-files.ts";

const repository = fileURLToPath(new URL("../../", import.meta.url));
const configFile = "mod-repo.json";
const lockFile = "runtime-lock.json";

function issue(code: string, detail: string, cause?: unknown) {
  return Object.assign(new Error(`${code}: ${detail}`, { cause }), { code });
}

function invalidTarget(field: string): never {
  throw issue("RUNTIME_TARGETS_INVALID", `Invalid runtime target ${field}.`);
}

function invalidLock(detail: string): never {
  throw issue("RUNTIME_LOCK_INVALID", detail);
}

function mismatch(detail: string): never {
  throw issue("RUNTIME_LOCK_MISMATCH", detail);
}

function readJson(root: string, file: string, code: string): unknown {
  try {
    return JSON.parse(readFileSync(join(root, file), "utf8"));
  } catch (cause) {
    throw issue(code, `The file ${file} is missing or unreadable.`, cause);
  }
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

const version = /^\d+(?:\.\d+){1,3}(?:-[a-zA-Z0-9]+(?:[.-][a-zA-Z0-9]+)*)?$/;
function parseTargets(value: unknown, invalid: (field: string) => never) {
  const values = object(value);
  const text = (field: string, pattern = version) => {
    const value = values[field];
    if (typeof value !== "string" || !pattern.test(value)) invalid(field);
    return value;
  };
  const { sdkMajor } = values;
  if (
    typeof sdkMajor !== "number" ||
    !Number.isSafeInteger(sdkMajor) ||
    sdkMajor < 1
  )
    invalid("sdkMajor");
  const temurin = text("temurin", /^\d+(?:\.\d+){0,3}\+\d+$/);
  if (Number(temurin.split(/[.+]/, 1)[0]) !== sdkMajor) invalid("temurin");
  return {
    minecraft: text("minecraft"),
    neoforge: text("neoforge"),
    sdkMajor,
    modDevGradle: text("modDevGradle"),
    gradle: text("gradle"),
    mdkRepository: text(
      "mdkRepository",
      /^NeoForgeMDKs\/[A-Za-z0-9][A-Za-z0-9._-]*$/,
    ),
    mdkRevision: text("mdkRevision", /^[0-9a-f]{40}$/),
    temurin,
    modLens: text("modLens"),
    zod: text("zod"),
  };
}

export type RuntimeTargets = ReturnType<typeof parseTargets>;

function configTargets(config: unknown): RuntimeTargets {
  const host = object(config);
  const compile = object(host.compile);
  const mdk = object(compile.mdk);
  const clientCheck = object(host.clientCheck);
  return parseTargets(
    {
      minecraft: object(host.game).version,
      neoforge: object(host.runtime).version,
      sdkMajor: compile.sdkMajor,
      modDevGradle: compile.modDevGradleVersion,
      gradle: compile.gradleVersion,
      mdkRepository: mdk.repository,
      mdkRevision: mdk.revision,
      temurin: compile.temurinVersion,
      modLens: clientCheck.modLensVersion,
      zod: clientCheck.zodVersion,
    },
    invalidTarget,
  );
}

export function readRuntimeTargets(root = repository): RuntimeTargets {
  return configTargets(readJson(root, configFile, "RUNTIME_TARGETS_INVALID"));
}

export function runtimeArtifactSpecs(targets: RuntimeTargets) {
  const mdkRoot = `${targets.mdkRepository.split("/")[1]}-${targets.mdkRevision}`;
  const mdkUrl = `https://codeload.github.com/${targets.mdkRepository}/zip/${targets.mdkRevision}`;
  const gradleName = `gradle-${targets.gradle}-bin.zip`;
  const neoForgeName = `neoforge-${targets.neoforge}-installer.jar`;
  const modLensName = `modlens-mcp-${targets.modLens}.tgz`;
  const zodName = `zod-${targets.zod}.tgz`;
  function temurin(platform: "win32" | "darwin", arch: "arm64" | "x64") {
    const vendorArch = arch === "arm64" ? "aarch64" : "x64";
    const vendorOs = platform === "win32" ? "windows" : "mac";
    const extension = platform === "win32" ? "zip" : "tar.gz";
    const release = targets.temurin.replace("+", "_");
    const tag = encodeURIComponent(`jdk-${targets.temurin}`);
    const name = `OpenJDK${targets.sdkMajor}U-jdk_${vendorArch}_${vendorOs}_hotspot_${release}.${extension}`;
    return {
      name,
      url: `https://github.com/adoptium/temurin${targets.sdkMajor}-binaries/releases/download/${tag}/${name}`,
      platform,
      arch,
    };
  }

  return {
    mdk: { name: `${mdkRoot}.zip`, url: mdkUrl },
    wrapper: {
      name: "gradle-wrapper.jar",
      url: mdkUrl,
      entry: `${mdkRoot}/gradle/wrapper/gradle-wrapper.jar`,
    },
    gradle: {
      name: gradleName,
      url: `https://services.gradle.org/distributions/${gradleName}`,
      mirrorUrl: `https://downloads.gradle.org/distributions/${gradleName}`,
    },
    neoforge: {
      name: neoForgeName,
      url: `https://maven.neoforged.net/releases/net/neoforged/neoforge/${targets.neoforge}/${neoForgeName}`,
    },
    modlens: {
      name: modLensName,
      url: `https://registry.npmjs.org/@creeperhost/modlens-mcp/-/${modLensName}`,
    },
    zod: { name: zodName, url: `https://registry.npmjs.org/zod/-/${zodName}` },
    "temurin-win32-x64": temurin("win32", "x64"),
    "temurin-darwin-arm64": temurin("darwin", "arm64"),
    "temurin-darwin-x64": temurin("darwin", "x64"),
  };
}

type RuntimeArtifactSpecs = ReturnType<typeof runtimeArtifactSpecs>;
export type RuntimeArtifactId = keyof RuntimeArtifactSpecs;
type ArtifactCheck = { size: number; sha256: string };
type RuntimeArtifacts = {
  [Id in RuntimeArtifactId]: RuntimeArtifactSpecs[Id] & ArtifactCheck;
};
export type RuntimeArtifactSpec = {
  name: string;
  url: string;
  platform?: NodeJS.Platform;
  arch?: NodeJS.Architecture;
  entry?: string;
  mirrorUrl?: string;
};
export type RuntimeArtifact = RuntimeArtifactSpec & ArtifactCheck;
export type RuntimeLock = {
  schemaVersion: 1;
  targets: RuntimeTargets;
  artifacts: RuntimeArtifacts;
  integrity: string;
};

export function createRuntimeLock(
  targets: RuntimeTargets,
  checks: Record<RuntimeArtifactId, ArtifactCheck>,
): RuntimeLock {
  const normalizedTargets = parseTargets(targets, invalidTarget);
  const specs = runtimeArtifactSpecs(normalizedTargets);
  const artifacts = Object.fromEntries(
    Object.entries(specs).map(([id, spec]) => {
      const { size, sha256 } = object(checks[id as RuntimeArtifactId]);
      if (
        typeof size !== "number" ||
        !Number.isSafeInteger(size) ||
        size <= 0 ||
        size > MAX_RUNTIME_BYTES
      )
        invalidLock(`Invalid size for ${id}.`);
      if (typeof sha256 !== "string" || !/^[0-9a-f]{64}$/.test(sha256))
        invalidLock(`Invalid SHA-256 for ${id}.`);
      return [id, { ...spec, size, sha256 }];
    }),
  ) as RuntimeArtifacts;
  const payload = {
    schemaVersion: 1 as const,
    targets: normalizedTargets,
    artifacts,
  };
  // Detect accidental edits to generated lock metadata during the offline check.
  const integrity = createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex");
  return { ...payload, integrity };
}

function validateLock(value: unknown): RuntimeLock {
  const lock = object(value);
  if (lock.schemaVersion !== 1)
    invalidLock("Invalid runtime lock schema version.");
  const targets = parseTargets(lock.targets, (field) =>
    invalidLock(`Invalid lock target ${field}.`),
  );
  const normalized = createRuntimeLock(
    targets,
    object(lock.artifacts) as RuntimeArtifacts,
  );
  if (!isDeepStrictEqual(lock.artifacts, normalized.artifacts))
    invalidLock(
      "The locked archive coordinates differ from the declared targets.",
    );
  if (!isDeepStrictEqual(lock, normalized))
    invalidLock("The runtime lock integrity check failed.");
  return normalized;
}

export function readRuntimeLock(root = repository): RuntimeLock {
  return validateLock(readJson(root, lockFile, "RUNTIME_LOCK_INVALID"));
}

export function syncRuntimeHostFields(config: unknown, lock: RuntimeLock) {
  if (!isDeepStrictEqual(configTargets(config), lock.targets))
    mismatch(
      "The runtime lock targets differ from the targets in mod-repo.json.",
    );
  const host = object(config);
  const compile = object(host.compile);
  const { artifacts } = lock;
  return {
    ...host,
    runtime: {
      ...object(host.runtime),
      installerSha256: artifacts.neoforge.sha256,
    },
    compile: {
      ...compile,
      gradleDistributionSha256: artifacts.gradle.sha256,
      wrapperJarSha256: artifacts.wrapper.sha256,
      mdk: { ...object(compile.mdk), archiveSha256: artifacts.mdk.sha256 },
    },
  };
}

export function validateRuntimeLock(
  config: unknown,
  value: unknown,
): RuntimeLock {
  const lock = validateLock(value);
  if (!isDeepStrictEqual(config, syncRuntimeHostFields(config, lock)))
    mismatch(
      "The runtime lock checksums differ from the host fields in mod-repo.json.",
    );
  return lock;
}

export function loadRuntimeLock(root = repository): RuntimeLock {
  return validateRuntimeLock(
    readJson(root, configFile, "RUNTIME_TARGETS_INVALID"),
    readJson(root, lockFile, "RUNTIME_LOCK_INVALID"),
  );
}
