import fs from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  checkPackagedResources,
  inputSha256,
  isMainJar,
  packagedMod,
  readBuildIdentity,
  readBuildRecord,
} from "./mod-build.ts";
import { safe } from "./runtime-files.ts";
import { entries, resolveModDir } from "./mod-identity.ts";
import { checkDependencies } from "./mod-deps.ts";
import { openZip } from "./zip.ts";
export { manifest } from "./mod-build.ts";
export function readFile(path: string) {
  const st = safe(path);
  if (!st?.isFile() || st.nlink !== 1 || st.size > 256 * 1024 * 1024)
    throw Error("INVALID_FILE");
  return fs.readFileSync(path);
}
export const hash = (data: Buffer | string) =>
  createHash("sha256").update(data).digest("hex");
export async function validateMod(cwd: string, modDir: string) {
  const { jar, jarSha256, modId, version } = inspectArtifact(
    resolveModDir(cwd, modDir),
  );
  return { jar, jarSha256, modId, version };
}
export function inspectArtifact(root: string) {
  const record = readBuildRecord(root);
  const { toolchain, toolchainSha256 } = readBuildIdentity();
  if (
    record.toolchainSha256 !== toolchainSha256 ||
    !isDeepStrictEqual(record.toolchain, toolchain) ||
    record.inputSha256 !== inputSha256(root)
  )
    throw Error("STALE_BUILD");
  if (!isMainJar(record.jar)) throw Error("INVALID_ID_OR_VERSION");
  const jar = join(root, record.jar),
    data = readFile(jar),
    jarSha256 = hash(data);
  if (jarSha256 !== record.jarSha256) throw Error("JAR_DIGEST_MISMATCH");
  const zip = openZip(data);
  checkPackagedResources(root, zip);
  const { meta, modId, version } = packagedMod(zip);
  if (
    !/^[a-z][a-z0-9_]{1,63}$/.test(modId) ||
    !/^\d[\w.+-]*$/.test(version) ||
    modId !== record.modId ||
    version !== record.version
  )
    throw Error("INVALID_ID_OR_VERSION");
  checkDependencies(meta, modId);
  const ids = zip.names
    .filter((name) => name.endsWith(".class"))
    .flatMap((name) => entries(zip.read(name), name));
  if (!ids.length || ids.some((id) => id !== modId))
    throw Error("INVALID_ENTRY");
  return {
    jar,
    jarSha256,
    modId,
    version,
    binding: {
      mod: modId,
      version,
      side: "client",
      toolchainSha256,
      inputSha256: record.inputSha256,
      dependenciesSha256: hash(JSON.stringify(meta.dependencies ?? {})),
    },
  };
}
