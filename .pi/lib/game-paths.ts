import { recovery } from "./runtime-recovery.ts";
import {
  closeSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  resolve,
  relative,
} from "node:path";
import { homedir } from "node:os";
import { isDeepStrictEqual } from "node:util";
import { readRuntimeTargets } from "./runtime-pins.ts";

const { minecraft: base, neoforge: loader } = readRuntimeTargets();
const target = "neoforge-" + loader,
  key = "gamer-agent-neoforge-" + base.replaceAll(".", "");
const sources = [
  "launcher_profiles.json",
  "launcher_profiles_microsoft_store.json",
];
export interface Binding {
  launcherRoot: string;
  profileFile: string;
  profileKey: string;
  gameDir: string;
  modInstallDir: string;
  versionId: string;
  minecraftVersion: string;
  loaderVersion: string;
  phase: "planned" | "actual";
  managed: boolean;
}
export interface RuntimeState extends Partial<Binding> {
  [key: string]: unknown;
  binding?: Binding;
}
export const statePath = (cwd: string) => join(cwd, ".gamer-agent.local.json");
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
export function readState(cwd: string): RuntimeState {
  try {
    const data = JSON.parse(readFileSync(statePath(cwd), "utf8"));
    if (!object(data)) throw new Error();
    return data;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw new Error("INVALID_WORKSPACE_STATE");
  }
}

export function writeState(cwd: string, patch: RuntimeState): RuntimeState {
  const next = { ...readState(cwd), ...patch };
  const file = statePath(cwd);
  const tmp = `${file}.tmp-${process.pid}-${randomUUID()}`;
  let ownsTemp = false;
  try {
    mkdirSync(dirname(file), { recursive: true });
    const fd = openSync(tmp, "wx");
    ownsTemp = true;
    try {
      writeFileSync(fd, `${JSON.stringify(next, null, 2)}\n`);
    } finally {
      closeSync(fd);
    }
    renameSync(tmp, file);
  } catch (cause) {
    if (ownsTemp) {
      try {
        rmSync(tmp, { force: true });
      } catch {
        /* Preserve the original write error. */
      }
    }
    throw new Error(
      `STATE_WRITE_FAILED: Cannot write the workspace state file at ${file}.`,
      { cause },
    );
  }
  return next;
}

export const expandHome = (p: string): string => {
  const t = p.trim();
  if (t !== "~" && !t.startsWith("~/")) return t;
  return join(process.env.HOME ?? process.env.USERPROFILE ?? "", t.slice(2));
};

export function resolveUserPath(cwd: string, path: string): string {
  if (typeof path !== "string" || !path.trim()) {
    throw new Error("INVALID_PATH_INPUT: Supply a nonempty path.");
  }
  return resolve(cwd, expandHome(path));
}

export function defaultLauncherRoot(
  platform: string = process.platform,
  home = homedir(),
  app = process.env.APPDATA,
) {
  if (platform === "win32" && app) return join(app, ".minecraft");
  if (platform === "darwin")
    return join(home, "Library", "Application Support", "minecraft");
  throw new PathIssue("NO_DEFAULT_ROOT");
}
interface Profile {
  file: string;
  key: string;
  name: string;
  type: string;
  version: string;
  loader: string;
  dir: string;
  shared?: boolean;
}
export class PathIssue extends Error {
  profiles: Profile[] = [];
  readonly launcherGameFile?: string;
  constructor(code: string, launcherGameFile?: string) {
    super(code);
    this.launcherGameFile = launcherGameFile;
  }
}
function requirePath(ok: unknown, code: string, launcherGameFile?: string): asserts ok {
  if (!ok) throw new PathIssue(code, launcherGameFile);
}
function readObject(file: string, code: string, launcherGameFile?: string) {
  return readObjectSource(file, code, launcherGameFile).data;
}
function readObjectSource(
  file: string,
  code: string,
  launcherGameFile?: string,
) {
  try {
    const bytes = readFileSync(file);
    const data: unknown = JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, ""));
    if (object(data)) return { data, bytes };
  } catch {
    /* Do not forward launcher content or parser excerpts. */
  }
  throw new PathIssue(code, launcherGameFile);
}
function directory(path: string) {
  requirePath(
    statSync(path, { throwIfNoEntry: false })?.isDirectory(),
    "INVALID_DIRECTORY",
  );
  return realpathSync.native(path);
}
function direct(path: string) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  requirePath(!stat?.isSymbolicLink(), "REDIRECTED_PATH");
  return stat;
}
function resolveId(root: string, id: string) {
  if (id !== "latest-release" && id !== "latest-snapshot") return id;
  const manifest = readObject(
    join(root, "versions", "version_manifest_v2.json"),
    "UNKNOWN_ALIAS",
  );
  const value = object(manifest.latest) && manifest.latest[id.slice(7)];
  requirePath(typeof value === "string", "UNKNOWN_ALIAS");
  return value;
}
function validateVersion(root: string, actual: boolean) {
  const versions = join(root, "versions");
  direct(versions);
  if (actual) {
    const targetDir = join(versions, target);
    direct(targetDir);
    const file = join(targetDir, target + ".json");
    direct(file);
    const v = readObject(file, "INVALID_VERSION");
    requirePath(v.id === target, "VERSION_CONFLICT");
    // This release has exactly one inheritance edge. Reject other parents and cycles.
    requirePath(
      v.inheritsFrom === base &&
        (v.jar === undefined || v.jar === base) &&
        (v.downloads === undefined ||
          (object(v.downloads) && !v.downloads.client)),
      "INVALID_PARENT",
    );
    const args = object(v.arguments) && v.arguments.game;
    requirePath(Array.isArray(args), "MISSING_ARGUMENTS");
    for (const [flag, value] of [
      ["--fml.mcVersion", base],
      ["--fml.neoForgeVersion", loader],
    ]) {
      const index = args.indexOf(flag);
      requirePath(
        index >= 0 &&
          args.lastIndexOf(flag) === index &&
          args[index + 1] === value,
        "VERSION_CONFLICT",
      );
    }
  }
  const dir = join(versions, base);
  direct(dir);
  const file = join(dir, base + ".json");
  const manifestStat = direct(file);
  requirePath(
    manifestStat?.isFile() && manifestStat.size <= 1024 * 1024,
    "INVALID_VERSION",
    file,
  );
  const { data: manifest, bytes } = readObjectSource(
    file,
    "INVALID_VERSION",
    file,
  );
  requirePath(manifest.id === base, "VERSION_CONFLICT", file);
  requirePath(
    manifest.inheritsFrom === undefined &&
      (manifest.jar === undefined || manifest.jar === base),
    "INVALID_BASE",
    file,
  );
  const client = object(manifest.downloads) && manifest.downloads.client;
  const clientJar = join(dir, base + ".jar");
  const stat = direct(clientJar);
  requirePath(
    object(client) &&
      stat &&
      stat.isFile() &&
      stat.size > 0 &&
      stat.size <= 128 * 1024 * 1024 &&
      client.size === stat.size,
    "INVALID_CLIENT",
    clientJar,
  );
  const clientSha1 = createHash("sha1")
    .update(readFileSync(clientJar))
    .digest("hex");
  requirePath(clientSha1 === client.sha1, "INVALID_CLIENT", clientJar);
  return {
    versionManifest: file,
    versionSha1: createHash("sha1").update(bytes).digest("hex"),
    clientJar,
    client: { ...client, size: stat.size, sha1: clientSha1 },
    clientStat: { mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs },
    manifest,
  };
}
export type LauncherVersion = ReturnType<typeof validateVersion>;
function same(left: string, right: string) {
  return relative(left, right) === "";
}
function scan(root: string) {
  const files: string[] = [],
    profiles: Profile[] = [];
  for (const file of sources) {
    const path = join(root, file);
    if (!direct(path)) continue;
    const data = readObject(path, "INVALID_PROFILE_FILE_" + file);
    requirePath(object(data.profiles), "INVALID_PROFILES_" + file);
    files.push(file);
    for (const [key, p] of Object.entries(data.profiles)) {
      requirePath(object(p), "INVALID_PROFILE_" + file);
      const raw = p.gameDir === undefined ? root : p.gameDir;
      requirePath(
        typeof raw === "string" && isAbsolute(raw),
        "INVALID_PROFILE_PATH",
      );
      const dir = statSync(raw, { throwIfNoEntry: false })?.isDirectory()
        ? realpathSync.native(raw)
        : resolve(raw);
      const id = typeof p.lastVersionId === "string" ? p.lastVersionId : "";
      let version = id;
      try {
        version = resolveId(root, id);
      } catch (error) {
        if (!(error instanceof PathIssue)) throw error;
      }
      profiles.push({
        file,
        key,
        name: typeof p.name === "string" ? p.name : "",
        type: typeof p.type === "string" ? p.type : "",
        dir,
        version,
        loader: version === target ? loader : "unknown",
      });
    }
  }
  requirePath(files.length, "NO_PROFILE_FILE");
  for (const p of profiles)
    p.shared =
      same(root, p.dir) ||
      profiles.some(
        (q) =>
          same(p.dir, q.dir) && (p.key !== q.key || p.version !== q.version),
      );
  return { files, profiles };
}
export interface Choice {
  path: string;
  profileFile?: string;
  profileKey?: string;
}
function inspect(
  cwd: string,
  choice: Choice,
  managed: boolean,
  selection: Binding["phase"] | "discover",
  recovering = false,
) {
  const path = resolveUserPath(cwd, choice.path);
  const source = sources.includes(basename(path)) ? basename(path) : undefined;
  const root = directory(source ? dirname(path) : path);
  const { files, profiles } = scan(root);
  try {
    const file = choice.profileFile ?? source;
    requirePath(
      file === undefined ||
        (files.includes(file) && (!source || source === file)),
      "INVALID_SOURCE",
    );
    const profileKey = choice.profileKey ?? key;
    if (!profileKey.trim())
      throw new Error("INVALID_PROFILE_KEY: Supply a nonempty key.");
    const matches = profiles.filter((p) => p.key === profileKey);
    // Only automatic discovery can adopt the reserved key. Explicit plans
    // and previously recorded selections must never change their meaning.
    const planned =
      selection === "discover" ? !matches.length : selection === "planned";
    let profileFile = file ?? files[0];
    let gameDir = join(root, "gamer-agent-" + base);
    if (planned) {
      requirePath(!matches.length, "PROFILE_KEY_TAKEN");
      requirePath(
        (recovering || !direct(gameDir)) &&
          !profiles.some((p) => same(p.dir, gameDir)),
        "INSTANCE_OCCUPIED",
      );
    } else {
      const match = matches.find((p) => !file || p.file === file);
      requirePath(match, "PROFILE_NOT_FOUND");
      requirePath(
        file ||
          matches.every(
            (p) => same(match.dir, p.dir) && match.version === p.version,
          ),
        "PROFILE_CONFLICT",
      );
      requirePath(!match.shared, "SHARED_INSTANCE");
      requirePath(
        resolveId(root, match.version) === target,
        "INCOMPATIBLE_VERSION",
      );
      profileFile = match.file;
      gameDir = directory(match.dir);
    }
    const modInstallDir = join(gameDir, "mods");
    const mods = direct(modInstallDir);
    requirePath(!mods || mods.isDirectory(), "INVALID_MODS");
    const launcherVersion = validateVersion(root, !planned);
    const binding: Binding = {
      launcherRoot: root,
      profileFile,
      profileKey,
      gameDir,
      modInstallDir,
      versionId: target,
      minecraftVersion: base,
      loaderVersion: loader,
      phase: planned ? "planned" : "actual",
      managed,
    };
    return { binding, launcherVersion };
  } catch (error) {
    if (error instanceof PathIssue) error.profiles = profiles;
    throw error;
  }
}
function record(cwd: string, next: Binding) {
  const state = readState(cwd);
  if (
    !isDeepStrictEqual(state.binding, next) ||
    Object.entries(next).some(([k, v]) => state[k] !== v)
  ) {
    writeState(cwd, { ...next, binding: next, runtime: undefined });
  }
  return next;
}
function recorded(cwd: string) {
  const state = readState(cwd);
  requirePath(
    state.binding || state.gameDir || state.launcherRoot,
    "NO_BINDING",
  );
  const b = state.binding;
  requirePath(
    object(b) &&
      typeof b.launcherRoot === "string" &&
      isAbsolute(b.launcherRoot) &&
      typeof b.managed === "boolean" &&
      (b.phase === "actual" ||
        (b.phase === "planned" && b.managed && b.profileKey === key)) &&
      typeof b.profileKey === "string" &&
      !!b.profileKey.trim() &&
      sources.includes(b.profileFile) &&
      Object.entries(b).every(([k, v]) => state[k] === v),
    "INVALID_BINDING",
  );
  return b;
}
export function assertGameBinding(cwd: string, expected: Binding) {
  requirePath(isDeepStrictEqual(recorded(cwd), expected), "BINDING_CHANGED");
}
function review(cwd: string, b: Binding, recovering = false) {
  const next = inspect(
    cwd,
    {
      path: b.launcherRoot,
      profileFile: b.profileFile,
      profileKey: b.profileKey,
    },
    b.managed,
    b.phase,
    recovering,
  );
  requirePath(isDeepStrictEqual(next.binding, b), "BINDING_CHANGED");
  return next;
}
export function checkGamePathsWithVersion(cwd: string) {
  const b = recorded(cwd);
  const pending = recovery(cwd, b);
  if (pending?.phase === "after") {
    const { launcherVersion } = review(cwd, { ...b, phase: "actual" });
    return { binding: b, launcherVersion };
  }
  return review(cwd, b, !!pending);
}
export function checkGamePaths(cwd: string) {
  return checkGamePathsWithVersion(cwd).binding;
}
export function activateBinding(cwd: string, expected: Binding) {
  const b = recorded(cwd);
  requirePath(isDeepStrictEqual(b, expected), "BINDING_CHANGED");
  requirePath(b.managed && b.phase === "planned", "NOT_PLANNED");
  return record(cwd, review(cwd, { ...b, phase: "actual" }).binding);
}
export function setGameDir(cwd: string, choice: Choice) {
  const planned = choice.profileKey === undefined;
  const phase = planned ? "planned" : "actual";
  return record(cwd, inspect(cwd, choice, planned, phase).binding);
}
export function ensureGameDir(cwd: string, discoverRoot = defaultLauncherRoot) {
  const state = readState(cwd);
  if (!state.binding && !state.gameDir && !state.launcherRoot) {
    try {
      const { binding } = inspect(
        cwd,
        { path: discoverRoot() },
        true,
        "discover",
      );
      return record(cwd, binding);
    } catch (error) {
      if (
        error instanceof PathIssue &&
        error.message === "INVALID_DIRECTORY" &&
        !error.profiles.length
      )
        throw new PathIssue("NO_DEFAULT_ROOT");
      throw error;
    }
  }
  try {
    return checkGamePaths(cwd);
  } catch (error) {
    if (state.runtime !== undefined) writeState(cwd, { runtime: undefined });
    throw error;
  }
}

function display(value: unknown) {
  return JSON.stringify(value).replace(
    /[^ -~]/g,
    (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
  );
}
function summarize(profiles: Profile[]) {
  const groups = new Map<string, string[]>();
  for (const { file, ...profile } of profiles) {
    const label = display(profile);
    const files = groups.get(label) ?? [];
    files.push(file);
    groups.set(label, files);
  }
  return [...groups]
    .map(([label, files]) => files.join(", ") + " " + label)
    .join("\n")
    .slice(0, 4000);
}
export const launcherRepairNext =
  "Check the reported file and launcher root. If the game is missing or damaged, explain the problem and ask the player to install or repair Minecraft Java Edition 1.21.1 in Minecraft Launcher. Wait for the player, then retry the path check.";

function pathNext(error: PathIssue) {
  if (error.launcherGameFile) return launcherRepairNext;
  switch (error.message) {
    case "NO_DEFAULT_ROOT":
      return "Check for a launcher root the player already supplied. If unknown, explain that discovery failed and ask for the launcher root. Pass it to set_game_dir.";
    case "NO_BINDING":
      return "Run try_set_game_dir to discover the launcher root, or use set_game_dir if the player supplied it.";
    case "INVALID_BINDING":
    case "BINDING_CHANGED":
    case "INVALID_DIRECTORY":
      return "Compare the recorded path with the available launcher profiles. Explain any mismatch. If the intended instance is unclear, ask which one to use. Record the verified selection with set_game_dir.";
    case "SHARED_INSTANCE":
      return "Check which profiles share the directory. Explain that changes would affect multiple profiles. If needed, ask which independent instance to use with set_game_dir.";
    case "PROFILE_KEY_TAKEN":
    case "PROFILE_CONFLICT":
    case "INSTANCE_OCCUPIED":
      return "Compare the existing launcher profile keys, versions and directories. Explain the conflict. If the choice is unclear, ask which instance to use. Pass its file and key to set_game_dir.";
    case "INVALID_SOURCE":
    case "PROFILE_NOT_FOUND":
      return "Compare the requested file and key with the available profiles. Explain any mismatch and ask only about an unresolved choice. Pass the verified pair to set_game_dir.";
    case "INVALID_VERSION":
    case "INVALID_PARENT":
    case "MISSING_ARGUMENTS":
    case "VERSION_CONFLICT":
    case "INCOMPATIBLE_VERSION":
      return "Check the profile and version metadata against NeoForge 21.1.268 for Minecraft Java Edition 1.21.1. Explain the mismatch before requesting a different profile or a repair.";
    case "NO_PROFILE_FILE":
      return "Verify the launcher root. If the profile file is missing, explain why it is needed and ask the player to open Minecraft Launcher.";
    case "INVALID_MODS":
    case "REDIRECTED_PATH":
      return "Check the reported directory layout. Explain the conflict and preserve existing files. Ask for another instance only if needed.";
    default:
      return "Check the reported profile file and explain the problem. If it needs repair, ask the player to restore it in Minecraft Launcher before retrying.";
  }
}

// Display names can change without changing the binding or invalidating build receipts.
function profileLabel(binding: Binding) {
  if (binding.phase === "planned") return "not created yet";
  const file = join(binding.launcherRoot, binding.profileFile);
  direct(file);
  const { profiles } = readObject(file, "INVALID_PROFILE_FILE_" + binding.profileFile);
  const entry = object(profiles) && profiles[binding.profileKey];
  return object(entry) && typeof entry.name === "string" && entry.name.trim()
    ? display(entry.name).slice(0, 1024)
    : "not specified";
}

export function pathResult(run: () => Binding) {
  try {
    const binding = run();
    const text =
      "PASS: " +
      binding.phase +
      " instance.\nLauncher profile name " +
      profileLabel(binding) +
      "\nProfile key " +
      display(binding.profileKey) +
      " in " +
      binding.profileFile +
      ".\nLauncher root " +
      display(binding.launcherRoot) +
      "\nMinecraft Java Edition " +
      binding.minecraftVersion +
      "\nInstance directory " +
      display(binding.gameDir) +
      "\nMods directory " +
      display(binding.modInstallDir);
    return {
      content: [{ type: "text" as const, text }],
      details: { ok: true, ...binding },
    };
  } catch (error) {
    if (!(error instanceof PathIssue)) throw error;
    const reason = error.message;
    const text = [
      "FAIL: " + reason,
      error.launcherGameFile ? display(error.launcherGameFile) : "",
      summarize(error.profiles),
      "NEXT: " + pathNext(error),
    ]
      .filter(Boolean)
      .join("\n");
    return {
      content: [{ type: "text" as const, text }],
      details: { ok: false, reason, profiles: error.profiles },
    };
  }
}
