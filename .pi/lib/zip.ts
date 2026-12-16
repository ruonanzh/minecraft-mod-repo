// Read-only classic JAR/ZIP subset. No extraction or package dependency in the extension host.
import fs from "node:fs";
import { inflateRawSync, crc32 } from "node:zlib";
import assert from "node:assert/strict";
const MiB = 1024 * 1024;
export function openZip(file: string | Buffer) {
  if (typeof file === "string") {
    const info = fs.lstatSync(file);
    assert(
      info.isFile() && info.size <= 256 * MiB,
      "Invalid archive size or type",
    );
  }
  const b = typeof file === "string" ? fs.readFileSync(file) : file;
  assert(b.length >= 22 && b.length <= 256 * MiB);
  const u16 = (i: number) => b.readUInt16LE(i),
    u32 = (i: number) => b.readUInt32LE(i);
  let end = b.length - 22;
  while (
    end >= Math.max(0, b.length - 65557) &&
    (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== b.length)
  )
    end--;
  assert(
    end >= Math.max(0, b.length - 65557) &&
      u32(end + 4) === 0 &&
      u16(end + 8) === u16(end + 10),
  );
  const start = u32(end + 16),
    entries = new Map<string, number>();
  assert(start + u32(end + 12) === end);
  let pos = start,
    total = 0;
  for (let i = 0; i < u16(end + 10); i++) {
    assert(
      u32(pos) === 0x02014b50 &&
        !(u16(pos + 8) & 1) &&
        [0, 8].includes(u16(pos + 10)),
    );
    const n = u16(pos + 28),
      name = new TextDecoder("utf8", { fatal: true }).decode(
        b.subarray(pos + 46, pos + 46 + n),
      );
    assert(
      n > 0 &&
        n <= 4096 &&
        !/[\\:\0]/.test(name) &&
        !name
          .replace(/\/$/, "")
          .split("/")
          .some((p) => !p || p === "." || p === "..") &&
        !entries.has(name),
      "Unsafe archive member",
    );
    assert((u16(pos + 40) & 0xf000) !== 0xa000 && u16(pos + 34) === 0);
    total += u32(pos + 24);
    assert(total <= 1024 * MiB);
    entries.set(name, pos);
    pos += 46 + n + u16(pos + 30) + u16(pos + 32);
  }
  assert.equal(pos, end);
  return {
    names: [...entries.keys()],
    read(name: string, maxBytes = 16 * MiB) {
      const c = entries.get(name);
      if (c === undefined) throw Error("Missing archive entry: " + name);
      const p = u32(c + 42),
        size = u32(c + 24),
        packed = u32(c + 20),
        method = u16(c + 10);
      assert(
        size <= Math.min(maxBytes, 256 * MiB) &&
          u32(p) === 0x04034b50 &&
          u16(p + 8) === method &&
          u16(p + 6) === u16(c + 8),
      );
      const n = u16(p + 26),
        at = p + 30 + n + u16(p + 28);
      assert(
        at + packed <= start &&
          b.subarray(p + 30, p + 30 + n).equals(Buffer.from(name)),
      );
      const data = b.subarray(at, at + packed);
      const out =
        method === 8
          ? inflateRawSync(data, { maxOutputLength: Math.max(1, size) })
          : Buffer.from(data);
      assert(
        out.length === size && crc32(out) === u32(c + 16),
        "Corrupt archive member",
      );
      return out;
    },
  };
}
