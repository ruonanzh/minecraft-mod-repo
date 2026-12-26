import fs from "node:fs";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import type { Binding } from "./game-paths.ts";
import { safe } from "./runtime-files.ts";
import { readRuntimeTargets } from "./runtime-pins.ts";

const hash = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
const journal = (cwd: string, b: Binding) =>
  join(
    b.launcherRoot,
    ".gamer-agent-" + hash(fs.realpathSync.native(cwd)) + ".pending",
  );
function identity(dir: string) {
  assert(safe(dir)?.isDirectory());
  const stat = fs.statSync(dir, { bigint: true });
  return [stat.dev, stat.ino, stat.birthtimeNs].join(":");
}
function directoryPair(dir: string) {
  assert.deepEqual(fs.readdirSync(dir), ["mods"]);
  const mods = join(dir, "mods");
  assert(safe(mods)?.isDirectory() && !fs.readdirSync(mods).length);
  return [identity(dir), identity(mods)];
}
export const profileName = "Gamer Agent 1.21.1 - NeoForge";
export function profileBytes(before: Buffer, b: Binding, created: string) {
  const doc = JSON.parse(before.toString().replace(/^\uFEFF/, ""));
  assert(!Object.hasOwn(doc.profiles, b.profileKey));
  doc.profiles[b.profileKey] = {
    name: profileName,
    type: "custom",
    created,
    gameDir: b.gameDir,
    lastVersionId: b.versionId,
    icon: "Furnace",
  };
  return Buffer.from(JSON.stringify(doc, null, 2) + "\n");
}
export function prepare(
  cwd: string,
  b: Binding,
  before: Buffer,
  created: string,
) {
  const file = journal(cwd, b),
    id = randomUUID();
  const stage = join(b.launcherRoot, ".ga-" + id);
  fs.mkdirSync(stage);
  fs.mkdirSync(join(stage, "mods"));
  const record = {
    id,
    created,
    b,
    workspace: identity(cwd),
    dirs: directoryPair(stage),
    before: hash(before),
    after: hash(profileBytes(before, b, created)),
  };
  fs.writeFileSync(file, JSON.stringify(record), { flag: "wx", flush: true });
  return { stage, file };
}
export function recovery(cwd: string, b: Binding) {
  if (!b.managed || b.phase !== "planned") return;
  const file = journal(cwd, b);
  if (!safe(file)) return;
  const record = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.deepEqual(record.b, b);
  assert.equal(identity(cwd), record.workspace);
  const { minecraft } = readRuntimeTargets();
  assert.equal(b.gameDir, join(b.launcherRoot, "gamer-agent-" + minecraft));
  assert.equal(b.modInstallDir, join(b.gameDir, "mods"));
  assert.match(record.id, /^[a-f0-9-]{36}$/);
  const stage = join(b.launcherRoot, ".ga-" + record.id);
  const staged = !!safe(stage);
  if (staged) assert(!safe(b.gameDir));
  assert.deepEqual(directoryPair(staged ? stage : b.gameDir), record.dirs);
  const profile = join(b.launcherRoot, b.profileFile);
  const backup = profile + ".gamer-agent-" + record.before + ".bak";
  assert.match(record.before, /^[0-9a-f]{64}$/);
  assert(safe(backup)?.isFile() && safe(profile)?.isFile());
  const before = fs.readFileSync(backup);
  assert.equal(hash(before), record.before);
  const next = profileBytes(before, b, record.created);
  assert.equal(hash(next), record.after);
  const current = hash(fs.readFileSync(profile));
  assert(current === record.before || (!staged && current === record.after));
  return {
    phase: current === record.before ? "before" : "after",
    file,
    profile,
    stage,
    staged,
    next,
  };
}
