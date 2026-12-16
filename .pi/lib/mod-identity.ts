import { basename, resolve } from "node:path";
import { modDirectory } from "./mod-build.ts";
export function resolveModDir(cwd: string, path: string) {
  const dir = resolve(cwd, path);
  if (dir !== modDirectory(cwd, basename(dir)))
    throw Error("INVALID_MOD_DIR: Choose a project directly under your_mods.");
  return dir;
}
// JVMS 4.4, 4.7.16. Only class-level runtime annotations define mod entries.
export function entries(data: Buffer, file: string) {
  let pos = 0;
  const one = () => data.readUInt8(pos++),
    two = () => {
      pos += 2;
      return data.readUInt16BE(pos - 2);
    },
    four = () => {
      pos += 4;
      return data.readUInt32BE(pos - 4);
    };
  if (four() !== 0xcafebabe || four() > 65) throw Error("INVALID_CLASS");
  const strings = new Map<number, string>(),
    classes = new Map<number, number>();
  const count = two();
  for (let i = 1; i < count; i++) {
    const tag = one();
    if (tag === 1) {
      const len = two();
      strings.set(i, data.toString("utf8", pos, pos + len));
      pos += len;
    } else if (tag === 7) classes.set(i, two());
    else if ([8, 16, 19, 20].includes(tag)) pos += 2;
    else if ([3, 4, 9, 10, 11, 12, 17, 18].includes(tag)) pos += 4;
    else if (tag === 15) pos += 3;
    else if (tag === 5 || tag === 6) {
      i++;
      pos += 8;
    } else throw Error("INVALID_CONSTANT");
  }
  const utf = () => strings.get(two());
  const flags = two(),
    name = strings.get(classes.get(two()) ?? 0);
  two();
  const interfaces = two();
  pos += interfaces * 2;
  const ids: string[] = [];
  function annotation(top: boolean) {
    const mod = utf() === "Lnet/neoforged/fml/common/Mod;" && top;
    let id;
    for (let n = two(); n--;) {
      const key = utf(),
        v = value();
      if (key === "value") id = v;
    }
    if (mod) {
      if (!id || name + ".class" !== file || flags & 0x600)
        throw Error("INVALID_ENTRY");
      ids.push(id);
    }
  }
  function value(): string | undefined {
    const tag = String.fromCharCode(one());
    if (tag === "s") return utf();
    if (tag === "@") annotation(false);
    else if (tag === "[") {
      for (let n = two(); n--;) value();
    } else if (tag === "e") pos += 4;
    else if ("BCDFIJSZc".includes(tag)) pos += 2;
    else throw Error("INVALID_ANNOTATION");
  }
  function attributes(top: boolean) {
    for (let n = two(); n--;) {
      const key = utf(),
        size = four(),
        end = pos + size;
      if (top && key === "RuntimeVisibleAnnotations") {
        for (let k = two(); k--;) annotation(true);
        if (pos !== end) throw Error("INVALID_ANNOTATION");
      }
      pos = end;
    }
  }
  for (let table = 0; table < 2; table++)
    for (let n = two(); n--;) {
      pos += 6;
      attributes(false);
    }
  attributes(true);
  if (pos !== data.length) throw Error("INVALID_CLASS");
  return ids;
}
