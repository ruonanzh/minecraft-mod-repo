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
export async function valid(file: string, pin: Pin, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const s = safe(file);
  return (
    !!s?.isFile() &&
    s.size === pin.size &&
    (await digest(file, pin.sha256 ? "sha256" : "sha1", signal)) ===
      (pin.sha256 ?? pin.sha1)
  );
}
export async function download(
  file: string,
  pin: Pin,
  signal?: AbortSignal,
  component = basename(file),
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
  assert(
    Number.isSafeInteger(pin.size) &&
      pin.size > 0 &&
      pin.size <= 300 * 1024 * 1024,
  );
  const failed = (code: string, cause?: unknown) =>
    downloadIssue(code, component, url.hostname, cause)!;
  const tmp = file + "." + randomUUID() + ".partial";
  const timeout = AbortSignal.timeout(600000);
  const abort = signal ? AbortSignal.any([timeout, signal]) : timeout;
  try {
    if (await valid(file, pin, signal)) return;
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
    const hash = createHash(pin.sha256 ? "sha256" : "sha1");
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
            if (size > pin.size) throw failed("RUNTIME_SIZE");
            hash.update(chunk);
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
      if (size !== pin.size) throw failed("RUNTIME_SIZE");
      if (hash.digest("hex") !== (pin.sha256 ?? pin.sha1))
        throw failed("RUNTIME_DIGEST");
      if (timeout.aborted)
        throw failed("RUNTIME_DOWNLOAD_NETWORK", timeout.reason);
      signal?.throwIfAborted();
      safe(file);
      fs.renameSync(tmp, file);
    } finally {
      output.destroy();
      await closed;
      fs.rmSync(tmp, { force: true });
    }
  } catch (error) {
    throw runtimeFileIssue(error, component) ?? error;
  }
}
