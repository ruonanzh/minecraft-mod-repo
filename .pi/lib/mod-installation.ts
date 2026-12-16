// Adapted from AOTA's staged installation. Keep receipts outside the loader's search directory.
import fs from "node:fs";
import { isDeepStrictEqual } from "node:util";
import type { Binding } from "./game-paths.ts";
import { join, dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { parse } from "../../vendor/smol-toml/index.cjs";
import { hash, manifest, readFile, validateMod } from "./mod-artifacts.ts";
import { openZip } from "./zip.ts";
import { safe } from "./runtime-files.ts";
import { verifiedRun } from "./test-evidence.ts";
import { checkGamePaths } from "./game-paths.ts";
import { boundModDirectory } from "./bound-mod.ts";
import { resolveModDir } from "./mod-identity.ts";
type Artifact = Awaited<ReturnType<typeof validateMod>> & { runId: string };
type Instance = Pick<
  Binding,
  "launcherRoot" | "profileFile" | "profileKey" | "gameDir" | "versionId"
>;
type Receipt = Omit<Artifact, "jar"> & {
  mod: string;
  dir: string;
  transaction: string;
  instance: Instance;
  before: string | null;
  afterHash: string;
};
function filename(r: Receipt) {
  if (
    !/^[a-z][a-z0-9_]{1,63}$/.test(r.modId) ||
    !/^\d[\w.+-]*$/.test(r.version) ||
    !/^\w{64}$/.test(r.jarSha256)
  )
    throw Error("INVALID_RECEIPT");
  return r.modId + "-" + r.version + ".jar";
}
function check(file: string, receipt: Receipt) {
  const bytes = readFile(file);
  if (hash(bytes) !== receipt.jarSha256) throw Error("INSTALLED_FILE_CHANGED");
  return bytes;
}
function ids(data: Buffer) {
  const zip = openZip(data);
  if (!zip.names.includes(manifest)) return [];
  const rows = (parse(zip.read(manifest).toString()) as { mods: unknown }).mods;
  if (!Array.isArray(rows) || !rows.length) throw Error("UNKNOWN_MOD");
  return rows.map((row) => {
    const id = (row as { modId: string }).modId;
    if (typeof id !== "string") throw Error("UNKNOWN_MOD");
    return id;
  });
}
export function applyInstallation(
  mod: string,
  binding: Instance,
  artifact?: Artifact,
) {
  const { launcherRoot, profileFile, profileKey, gameDir, versionId } = binding;
  const instance = {
    launcherRoot,
    profileFile,
    profileKey,
    gameDir,
    versionId,
  };
  const dir = join(gameDir, "mods");
  const project = join(mod, ".pi-mod.json");
  const metadata = () => (safe(project) ? readFile(project).toString() : null);
  function publish(text: string | null) {
    if (text === null) {
      fs.unlinkSync(project);
      return;
    }
    const temp = project + "." + randomUUID();
    fs.writeFileSync(temp, text, { flag: "wx" });
    try {
      fs.renameSync(temp, project);
    } finally {
      if (safe(temp)) fs.unlinkSync(temp);
    }
  }
  function rollbackMetadata(r: Receipt) {
    const actual = metadata();
    if (actual === r.before) return;
    if (actual === null || hash(actual) !== r.afterHash)
      throw Error("PROJECT_METADATA_CHANGED");
    publish(r.before);
  }
  const receipt = join(dirname(dir), ".gamer-agent-" + hash(mod) + ".json");
  const backup = receipt + ".backup",
    pending = receipt + ".pending",
    journal = receipt + ".old",
    stage = receipt + ".stage";
  const path = (r: Receipt) => join(dir, filename(r));
  function read(file: string): Receipt {
    const r = JSON.parse(readFile(file).toString());
    if (
      r.mod !== mod ||
      r.dir !== dir ||
      !isDeepStrictEqual(r.instance, instance)
    )
      throw Error("WRONG_INSTANCE");
    filename(r);
    return r;
  }
  // Publish complete sidecars only. Temporary files have no loader-visible suffix.
  function writeComplete(file: string, data: string | Buffer) {
    const temp = file + "." + randomUUID();
    try {
      fs.writeFileSync(temp, data, { flag: "wx" });
      if (!readFile(temp).equals(Buffer.from(data))) throw Error("SHORT_WRITE");
      if (safe(file)) throw Error("INSTALL_CONFLICT");
      fs.renameSync(temp, file);
    } finally {
      if (safe(temp)) fs.unlinkSync(temp);
    }
  }
  // Keep the stage until the receipt commits. A matching digest alone does not
  // establish ownership if another process created the destination first.
  function linked(r: Receipt) {
    if (!safe(stage) || !safe(path(r))) return false;
    const a = fs.lstatSync(stage, { bigint: true }),
      b = fs.lstatSync(path(r), { bigint: true });
    if (
      !a.isFile() ||
      !b.isFile() ||
      !a.ino ||
      a.dev !== b.dev ||
      a.ino !== b.ino
    )
      return false;
    if (a.nlink !== BigInt(2) || hash(fs.readFileSync(stage)) !== r.jarSha256)
      throw Error("INSTALL_CONFLICT");
    return true;
  }
  // A receipt rename commits an update. Until then, restore the previous bytes.
  function recover() {
    const old = safe(receipt) ? read(receipt) : undefined;
    if (safe(journal)) {
      const previous = read(journal);
      if (!safe(pending) && old?.transaction === previous.transaction)
        rollbackMetadata(previous);
      if (safe(backup) && old?.transaction !== previous.transaction) {
        check(backup, previous);
        fs.unlinkSync(backup);
      }
    }
    if (safe(pending)) {
      const next = read(pending);
      rollbackMetadata(next);
      if (linked(next)) fs.unlinkSync(path(next));
      if (safe(stage)) {
        check(stage, next);
        fs.unlinkSync(stage);
      }
      fs.unlinkSync(pending);
    }
    if (safe(backup)) {
      if (old && hash(readFile(backup)) === old.jarSha256) {
        if (safe(path(old))) throw Error("RESTORE_CONFLICT");
        fs.renameSync(backup, path(old));
      } else throw Error("CHECK_BACKUP");
    }
    if (safe(stage) && old && linked(old)) fs.unlinkSync(stage);
    if (safe(stage)) throw Error("UNKNOWN_STAGE");
    if (safe(journal)) fs.unlinkSync(journal);
    return old;
  }
  safe(dir);
  const old = recover();
  const before = metadata();
  const info = JSON.parse(before ?? "{}");
  if (!info || typeof info !== "object" || Array.isArray(info))
    throw Error("INVALID_PROJECT_METADATA");
  if (old) {
    if (
      info.installedDir !== filename(old) ||
      info.artifactHash !== old.jarSha256 ||
      !isDeepStrictEqual(info.instance, instance)
    )
      throw Error("WRONG_INSTANCE");
  } else if (info.installedDir || info.artifactHash || info.instance)
    throw Error("UNKNOWN_INSTALLATION");
  if (!old && !artifact) throw Error("NO_RECEIPT");
  if (old) {
    if (artifact && artifact.modId !== old.modId) throw Error("ID_CHANGED");
    if (!ids(check(path(old), old)).includes(old.modId))
      throw Error("INVALID_RECEIPT");
  }
  const id = old?.modId ?? artifact!.modId;
  if (safe(dir))
    for (const file of fs.readdirSync(dir)) {
      if (!/\.jar$/i.test(file) || (old && filename(old) === file)) continue;
      if (ids(readFile(join(dir, file))).includes(id))
        throw Error("DUPLICATE_MOD_ID");
    }
  const next = artifact
    ? {
        mod,
        dir,
        modId: artifact.modId,
        version: artifact.version,
        jarSha256: artifact.jarSha256,
        runId: artifact.runId,
        transaction: randomUUID(),
        instance,
        before,
        afterHash: "",
      }
    : undefined;
  if (next && safe(path(next)) && (!old || filename(old) !== filename(next)))
    throw Error("UNOWNED_FILE");
  if (next) {
    info.name ??= next.modId;
    Object.assign(info, {
      installedDir: filename(next),
      artifactHash: next.jarSha256,
      instance,
    });
  } else {
    delete info.installedDir;
    delete info.artifactHash;
    delete info.instance;
  }
  if (
    old &&
    next &&
    filename(old) === filename(next) &&
    old.jarSha256 === next.jarSha256
  ) {
    if (old.runId !== next.runId) {
      const temp = receipt + "." + randomUUID();
      try {
        writeComplete(temp, JSON.stringify({ ...old, runId: next.runId }));
        fs.renameSync(temp, receipt);
      } finally {
        if (safe(temp)) fs.unlinkSync(temp);
      }
    }
    return { modId: id, runId: next.runId };
  }
  const after = JSON.stringify(info, null, 2) + "\n";
  const change = { before, afterHash: hash(after) };
  fs.mkdirSync(dir, { recursive: true });
  try {
    if (next && artifact) {
      const data = check(artifact.jar, next);
      writeComplete(pending, JSON.stringify({ ...next, ...change }));
      writeComplete(stage, data);
      check(stage, next);
    }
    if (old) {
      check(path(old), old);
      writeComplete(journal, JSON.stringify({ ...old, ...change }));
      fs.renameSync(path(old), backup);
      check(backup, old);
    }
    if (next) {
      fs.linkSync(stage, path(next));
      if (!linked(next)) throw Error("INSTALL_CONFLICT");
    }
    if (metadata() !== before) throw Error("PROJECT_METADATA_CHANGED");
    publish(after);
    if (next) {
      fs.renameSync(pending, receipt);
      fs.unlinkSync(stage);
    } else fs.unlinkSync(receipt);
  } catch (error) {
    recover();
    throw error;
  }
  if (old) {
    check(backup, old);
    fs.unlinkSync(backup);
    fs.unlinkSync(journal);
  }
  return { modId: id, runId: next?.runId };
}
export async function changeInstallation(
  cwd: string,
  entries: unknown[],
  action: "install" | "uninstall",
  requested?: string,
) {
  const { workspace, mod } = await boundModDirectory(
    cwd,
    entries,
    "Use a mod creation session.",
  );
  const raw = (
    entries as { type: string; customType: string; data: { modPath: string } }[]
  ).findLast((e) => e.type === "custom" && e.customType === "mod")!.data
    .modPath;
  if (
    fs.realpathSync.native(resolveModDir(cwd, raw)) !== mod ||
    (requested && resolveModDir(cwd, requested) !== resolveModDir(cwd, raw))
  )
    throw Error("WRONG_PROJECT");
  const binding = checkGamePaths(workspace);
  if (binding.phase !== "actual") throw Error("INSTANCE_NOT_READY");
  let artifact;
  if (action === "install") {
    const a = await validateMod(workspace, mod);
    const runId = await verifiedRun(mod, a.jarSha256).catch((error) => {
      throw Error("TEST_REQUIRED: " + error.message);
    });
    if ((await validateMod(workspace, mod)).jarSha256 !== a.jarSha256)
      throw Error("BUILD_CHANGED");
    artifact = { ...a, runId };
  }
  if (JSON.stringify(checkGamePaths(workspace)) !== JSON.stringify(binding))
    throw Error("INSTANCE_CHANGED");
  return applyInstallation(mod, binding, artifact);
}
