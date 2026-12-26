import fs from "node:fs";
import { basename, dirname } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import assert from "node:assert/strict";
import {
  downloadIssue,
  RuntimeIssue,
  runtimeFileIssue,
} from "./runtime-diagnostics.ts";

export type Pin = { url: string; size: number; sha1?: string; sha256?: string };
type DownloadPin =
  | Pin
  | { url: string; size?: number; sha256: string }
  | { url: string; size?: number; sha512: string };
type DownloadOptions = { replaceInvalid?: boolean };

export const MAX_RUNTIME_BYTES = 300 * 1024 * 1024;

function checksum(pin: DownloadPin) {
  if ("sha512" in pin) return { algorithm: "sha512", expected: pin.sha512 };
  if (pin.sha256) return { algorithm: "sha256", expected: pin.sha256 };
  return { algorithm: "sha1", expected: "sha1" in pin ? pin.sha1 : undefined };
}
export function safe(file: string) {
  for (let p = file; dirname(p) !== p; p = dirname(p)) {
    const s = fs.lstatSync(p, { throwIfNoEntry: false });
    if (s?.isSymbolicLink()) throw Error("REDIRECTED_RUNTIME_PATH");
  }
  return fs.lstatSync(file, { throwIfNoEntry: false });
}
export async function digest(
  file: string,
  algorithm = "sha256",
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  assert(safe(file)?.isFile());
  const hash = createHash(algorithm);
  for await (const chunk of fs.createReadStream(file, { signal }))
    hash.update(chunk);
  return hash.digest("hex");
}
async function matches(
  file: string,
  stat: fs.Stats | undefined,
  pin: DownloadPin,
  signal?: AbortSignal,
) {
  const { algorithm, expected } = checksum(pin);
  return (
    !!stat?.isFile() &&
    (pin.size === undefined
      ? stat.size > 0 && stat.size <= MAX_RUNTIME_BYTES
      : stat.size === pin.size) &&
    (await digest(file, algorithm, signal)) === expected
  );
}
export async function valid(file: string, pin: Pin, signal?: AbortSignal) {
  signal?.throwIfAborted();
  return matches(file, safe(file), pin, signal);
}
export async function download(
  file: string,
  pin: DownloadPin,
  signal?: AbortSignal,
  component = basename(file),
  { replaceInvalid = true }: DownloadOptions = {},
) {
  const url = new URL(pin.url);
  assert(
    url.protocol === "https:" &&
      [
        "maven.neoforged.net",
        "libraries.minecraft.net",
        "registry.npmjs.org",
        "piston-data.mojang.com",
        "services.gradle.org",
        "downloads.gradle.org",
        "codeload.github.com",
        "github.com",
      ].includes(url.host),
  );
  const limit = pin.size ?? MAX_RUNTIME_BYTES;
  assert(Number.isSafeInteger(limit) && limit > 0 && limit <= MAX_RUNTIME_BYTES);
  const { algorithm, expected } = checksum(pin);
  const digits = { sha1: 40, sha256: 64, sha512: 128 }[algorithm];
  assert(typeof expected === "string" && expected.length === digits && /^[0-9a-f]+$/.test(expected));
  const failed = (code: string, cause?: unknown) =>
    downloadIssue(code, component, url.hostname, cause)!;
  const cacheConflict = () =>
    Error("Runtime cache entry already exists with different contents: " + file);
  const tmp = file + "." + randomUUID() + ".partial";
  const timeout = AbortSignal.timeout(600000);
  const abort = signal ? AbortSignal.any([timeout, signal]) : timeout;
  try {
    signal?.throwIfAborted();
    const cached = safe(file);
    if (cached && (await matches(file, cached, pin, signal)))
      return {
        source: "cache" as const,
        size: cached.size,
        sha256: algorithm === "sha512"
          ? await digest(file, "sha256", signal)
          : algorithm === "sha256" ? expected : undefined,
      };
    if (cached && !replaceInvalid) throw cacheConflict();
    fs.mkdirSync(dirname(file), { recursive: true });
    const response = await fetch(url, { signal: abort }).catch(
      (error: unknown) => {
        signal?.throwIfAborted();
        throw failed("RUNTIME_DOWNLOAD_NETWORK", error);
      },
    );
    if (
      !response.ok ||
      !response.body ||
      (response.url && !response.url.startsWith("https:"))
    ) {
      await response.body?.cancel().catch(() => undefined);
      throw failed(
        response.status >= 400 && response.status <= 599
          ? "RUNTIME_DOWNLOAD_" + response.status
          : "RUNTIME_DOWNLOAD_RESPONSE",
      );
    }
    const hash = createHash(algorithm);
    const lockHash = algorithm === "sha512" ? createHash("sha256") : undefined;
    let size = 0;
    const output = fs.createWriteStream(tmp, { flags: "wx" });
    const closed = new Promise<void>((resolve) =>
      output.once("close", resolve),
    );
    try {
      await pipeline(
        response.body as unknown as AsyncIterable<Uint8Array>,
        async function* (source) {
          for await (const chunk of source) {
            size += chunk.byteLength;
            if (size > limit) throw failed("RUNTIME_SIZE");
            hash.update(chunk);
            lockHash?.update(chunk);
            yield chunk;
          }
        },
        output,
        { signal: abort },
      ).catch((error: unknown) => {
        signal?.throwIfAborted();
        if (error instanceof RuntimeIssue) throw error;
        const fileIssue = runtimeFileIssue(error, component);
        if (fileIssue) throw fileIssue;
        const io = (error as NodeJS.ErrnoException | undefined)?.syscall;
        if (io === "open" || io === "write") throw error;
        throw failed("RUNTIME_DOWNLOAD_NETWORK", error);
      });
      if (!size || (pin.size !== undefined && size !== pin.size))
        throw failed("RUNTIME_SIZE");
      const verified = hash.digest("hex");
      if (verified !== expected) throw failed("RUNTIME_DIGEST");
      if (timeout.aborted)
        throw failed("RUNTIME_DOWNLOAD_NETWORK", timeout.reason);
      signal?.throwIfAborted();
      safe(file);
      if (replaceInvalid) fs.renameSync(tmp, file);
      else {
        try {
          fs.linkSync(tmp, file);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
          if (!(await matches(file, safe(file), { ...pin, size }, signal)))
            throw cacheConflict();
        }
      }
      return {
        source: "download" as const,
        size,
        sha256: lockHash?.digest("hex") ?? (algorithm === "sha256" ? verified : undefined),
      };
    } finally {
      output.destroy();
      await closed;
      fs.rmSync(tmp, { force: true });
    }
  } catch (error) {
    throw runtimeFileIssue(error, component) ?? error;
  }
}

export async function downloadWithMirror(
  file: string,
  pin: DownloadPin & { mirrorUrl?: string },
  signal?: AbortSignal,
  component = basename(file),
  options?: DownloadOptions,
) {
  try {
    return await download(file, pin, signal, component, options);
  } catch (error) {
    signal?.throwIfAborted();
    if (
      !pin.mirrorUrl ||
      !(error instanceof RuntimeIssue) ||
      !/^(?:RUNTIME_DOWNLOAD_NETWORK|RUNTIME_DOWNLOAD_5\d\d)$/.test(error.code)
    )
      throw error;
    return await download(file, { ...pin, url: pin.mirrorUrl }, signal, component, options);
  }
}
