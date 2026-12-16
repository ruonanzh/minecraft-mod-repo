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

const base = "1.21.1",
  loader = "21.1.268",
  target = "neoforge-" + loader,
  key = "gamer-agent-neoforge-1211";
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
  try {
    const data = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    if (object(data)) return data;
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
  for (const id of actual ? [target, base] : [base]) {
    const dir = join(versions, id);
    direct(dir);
    const file = join(dir, id + ".json");
    direct(file);
    const launcherGameFile = id === base ? file : undefined;
    const v = readObject(file, "INVALID_VERSION", launcherGameFile);
    requirePath(v.id === id, "VERSION_CONFLICT", launcherGameFile);
    if (id === target) {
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
    } else {
      requirePath(
        v.inheritsFrom === undefined && (v.jar === undefined || v.jar === base),
        "INVALID_BASE",
        file,
      );
      const client = object(v.downloads) && v.downloads.client;
      const jar = join(dir, id + ".jar");
      const stat = direct(jar);
      requirePath(
        object(client) &&
          stat?.isFile() &&
          stat.size > 0 &&
          stat.size <= 128 * 1024 * 1024 &&
          client.size === stat.size &&
          createHash("sha1").update(readFileSync(jar)).digest("hex") ===
            client.sha1,
        "INVALID_CLIENT",
        jar,
      );
    }
  }
}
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
  planned: boolean,
  recovering = false,
): Binding {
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
    let profileFile = file ?? files[0];
    let gameDir = join(root, "gamer-agent-1.21.1");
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
    validateVersion(root, !planned);
    return {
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
function review(cwd: string, b: Binding, recovering = false) {
  const next = inspect(
    cwd,
    {
      path: b.launcherRoot,
      profileFile: b.profileFile,
      profileKey: b.profileKey,
    },
    b.managed,
    b.phase === "planned",
    recovering,
  );
  requirePath(isDeepStrictEqual(next, b), "BINDING_CHANGED");
  return next;
}
export function checkGamePaths(cwd: string) {
  const b = recorded(cwd);
  const pending = recovery(cwd, b);
  if (pending?.phase === "after") {
    review(cwd, { ...b, phase: "actual" });
    return b;
  }
  return review(cwd, b, !!pending);
}
export function activateBinding(cwd: string, expected: Binding) {
  const b = recorded(cwd);
  requirePath(isDeepStrictEqual(b, expected), "BINDING_CHANGED");
  requirePath(b.managed && b.phase === "planned", "NOT_PLANNED");
  return record(cwd, review(cwd, { ...b, phase: "actual" }));
}
export function setGameDir(cwd: string, choice: Choice) {
  const planned = choice.profileKey === undefined;
  return record(cwd, inspect(cwd, choice, planned, planned));
}
export function ensureGameDir(cwd: string) {
  const state = readState(cwd);
  if (!state.binding && !state.gameDir && !state.launcherRoot)
    return setGameDir(cwd, { path: defaultLauncherRoot() });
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
export function pathResult(run: () => Binding) {
  try {
    const binding = run();
    const text =
      "PASS: " +
      binding.phase +
      " instance. Launcher profile " +
      display(binding.profileKey) +
      " in " +
      binding.profileFile +
      ".\nInstance directory " +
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
    const next =
      reason === "PROFILE_KEY_TAKEN" || reason === "PROFILE_CONFLICT"
        ? "Ask the player to select an existing launcher profile by file and key or choose another launcher root. Use set_game_dir."
        : reason === "INVALID_CLIENT" || reason === "INVALID_VERSION"
          ? "Check Minecraft Java Edition 1.21.1 in Minecraft Launcher. Retry the path check after restoring the version files."
          : "Check the launcher root and launcher profiles. Use set_game_dir with the player's selection.";
    const text = ["FAIL: " + reason, summarize(error.profiles), "NEXT: " + next]
      .filter(Boolean)
      .join("\n");
    return {
      content: [{ type: "text" as const, text }],
      details: { ok: false, reason, profiles: error.profiles },
    };
  }
}
