import fs from "node:fs";
import { dirname } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import assert from "node:assert/strict";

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
export async function download(file: string, pin: Pin, signal?: AbortSignal) {
  if (await valid(file, pin, signal)) return;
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
  const tmp = file + "." + randomUUID() + ".partial";
  fs.mkdirSync(dirname(file), { recursive: true });
  const timeout = AbortSignal.timeout(600000);
  const abort = signal ? AbortSignal.any([timeout, signal]) : timeout;
  const response = await fetch(url, { signal: abort });
  if (
    !response.ok ||
    !response.body ||
    (response.url && !response.url.startsWith("https:"))
  ) {
    await response.body?.cancel();
    throw Error("RUNTIME_DOWNLOAD_" + response.status);
  }
  const hash = createHash(pin.sha256 ? "sha256" : "sha1");
  let size = 0;
  const output = fs.createWriteStream(tmp, { flags: "wx" });
  const closed = new Promise<void>((resolve) => output.once("close", resolve));
  try {
    await pipeline(
      response.body as unknown as AsyncIterable<Uint8Array>,
      async function* (source) {
        for await (const chunk of source) {
          size += chunk.byteLength;
          if (size > pin.size) throw Error("RUNTIME_SIZE");
          hash.update(chunk);
          yield chunk;
        }
      },
      output,
      { signal: abort },
    );
    if (size !== pin.size || hash.digest("hex") !== (pin.sha256 ?? pin.sha1))
      throw Error("RUNTIME_DIGEST");
    abort.throwIfAborted();
    safe(file);
    fs.renameSync(tmp, file);
  } finally {
    output.destroy();
    await closed;
    fs.rmSync(tmp, { force: true });
  }
}
