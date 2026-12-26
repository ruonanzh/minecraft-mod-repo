import fs from "node:fs";
import { prepare, recovery, profileBytes, profileName } from "./runtime-recovery.ts";
import type { RuntimeReport, Source } from "./runtime-report.ts";
import { basename, join, dirname, delimiter, relative } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import assert from "node:assert/strict";
import {
  activateBinding,
  assertGameBinding,
  checkGamePaths,
  checkGamePathsWithVersion,
  type Binding,
} from "./game-paths.ts";
import { digest, safe, download, valid, type Pin } from "./runtime-files.ts";
import { runtimeCompatibility } from "./runtime-compatibility.ts";
import { loadRuntimeLock, readRuntimeTargets } from "./runtime-pins.ts";
import {
  assertLauncherClientUnchanged,
  assertVanillaClientPin,
  developmentDownload,
} from "./launcher-game.ts";
import { layout, resolveJava } from "./runtime-java.ts";
import { runtimePlayReceiptPaths } from "./runtime-layout.ts";
import { openZip } from "./zip.ts";
import { runProcess } from "./proc.ts";
import {
  processDiagnostic,
  RuntimeIssue,
  runtimeFileIssue,
} from "./runtime-diagnostics.ts";

const win = process.platform === "win32";
const { minecraft, neoforge, sdkMajor } = readRuntimeTargets();
const { neoForge: neoForgePins } = runtimeCompatibility(minecraft, neoforge);
const target = "neoforge-" + neoforge,
  base = `versions/${minecraft}/${minecraft}`,
  version = "versions/" + target + "/" + target;
const { neoFormVersion } = neoForgePins;
const client = `libraries/net/minecraft/client/${neoFormVersion}/client-${neoFormVersion}-`;
const nf = `libraries/net/neoforged/neoforge/${neoforge}/${target}-`;
const loaderLabel = `NeoForge ${neoforge}`;
const installerLabel = `${loaderLabel} installer`;
const parse = (b: Buffer) => JSON.parse(b.toString().replace(/^\uFEFF/, ""));
const raw = (p: string) => {
  assert(safe(p)?.isFile());
  return fs.readFileSync(p);
};
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const pathFor = (root: string, rel: string) => {
  assert(/^[a-zA-Z0-9+._-][a-zA-Z0-9+._/-]*$/.test(rel) && !rel.includes(".."));
  const file = join(root, rel);
  safe(file);
  return file;
};
const existingFileConflict = (relativeFile: string) =>
  new RuntimeIssue(
    "EXISTING_FILE_CONFLICT",
    loaderLabel,
    `The file ${relativeFile} in the launcher root conflicts with the verified runtime.`,
    "Review the conflicting launcher file with the player before retrying.",
  );
const profileChanged = (profileFile: string) =>
  new RuntimeIssue(
    "PROFILE_CHANGED",
    "launcher profile",
    `${profileFile} changed during installation.`,
    "Close Minecraft and Minecraft Launcher. Run check_game_paths before retrying.",
  );

export async function publish(
  b: Binding,
  stage: string,
  files: Map<string, string>,
  recheck: () => void | Promise<void>,
  finish: () => void | Promise<void>,
  signal?: AbortSignal,
  receipt?: string,
  cwd?: string,
) {
  const profile = join(b.launcherRoot, b.profileFile);
  const before = raw(profile);
  const created = new Date().toISOString();
  let transaction: ReturnType<typeof prepare> | undefined;
  const planned = b.phase === "planned";
  const added = new Map<string, string>(),
    dirs: string[] = [];
  const tmp = profile + "." + randomUUID() + ".tmp";
  let after: Buffer | undefined;
  const previous = receipt && safe(receipt) ? raw(receipt) : undefined;
  const next = Buffer.from(JSON.stringify(Object.fromEntries(files)));
  const pending = receipt && receipt + "." + randomUUID();
  let published = false;
  const guard = () => {
    signal?.throwIfAborted();
    if (!safe(profile)?.isFile() || !raw(profile).equals(before))
      throw profileChanged(b.profileFile);
  };
  try {
    if (planned) {
      if (Object.hasOwn(parse(before).profiles, b.profileKey))
        throw new RuntimeIssue(
          "PROFILE_KEY_TAKEN",
          "launcher profile",
          `${b.profileFile} already contains the planned profile key.`,
          "Run check_game_paths and review the existing launcher profile with the player.",
        );
      after = profileBytes(before, b, created);
      const backup = profile + ".gamer-agent-" + sha(before) + ".bak";
      if (!safe(backup))
        fs.writeFileSync(backup, before, {
          flag: "wx",
          flush: true,
          mode: 0o600,
        });
      assert(raw(backup).equals(before));
      fs.writeFileSync(tmp, after, { flag: "wx", flush: true, mode: 0o600 });
    }
    guard();
    if (receipt && pending) {
      fs.writeFileSync(pending, next, { flag: "wx", flush: true });
      safe(receipt);
      fs.renameSync(pending, receipt);
      published = true;
    }
    for (const [rel, hash] of files) {
      guard();
      const to = pathFor(b.launcherRoot, rel);
      if (safe(to)) {
        if (
          !safe(to)?.isFile() ||
          (await digest(to, "sha256", signal)) !== hash
        )
          throw existingFileConflict(rel);
        continue;
      }
      fs.mkdirSync(dirname(to), { recursive: true });
      const staged = to + "." + randomUUID() + ".tmp";
      try {
        await fs.promises.copyFile(
          pathFor(stage, rel),
          staged,
          fs.constants.COPYFILE_EXCL,
        );
        assert.equal(await digest(staged, "sha256", signal), hash);
        guard();
        safe(to);
        try {
          fs.linkSync(staged, to);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "EEXIST")
            throw existingFileConflict(rel);
          throw error;
        }
        added.set(to, hash);
      } finally {
        fs.rmSync(staged, { force: true });
      }
    }
    for (const [file, hash] of added)
      assert.equal(await digest(file, "sha256", signal), hash);
    await recheck();
    guard();

    if (planned && cwd) {
      transaction = prepare(cwd, b, before, created);
      guard();
      assert(!safe(b.gameDir));
      fs.renameSync(transaction.stage, b.gameDir);
      dirs.push(b.gameDir, b.modInstallDir);
    } else
      for (const dir of planned
        ? [b.gameDir, b.modInstallDir]
        : [b.modInstallDir]) {
        if (!safe(dir)) {
          fs.mkdirSync(dir);
          dirs.push(dir);
        } else assert(!planned && safe(dir)?.isDirectory());
      }
    guard();
    if (after) {
      fs.renameSync(tmp, profile);
      assert(raw(profile).equals(after));
    }
    await finish();
  } catch (err) {
    if (published && receipt && pending && raw(receipt).equals(next)) {
      if (previous) {
        fs.writeFileSync(pending, previous, { flag: "wx" });
        fs.renameSync(pending, receipt);
      } else fs.unlinkSync(receipt);
    }
    if (after && safe(profile)?.isFile() && raw(profile).equals(after)) {
      fs.writeFileSync(tmp, before, { flag: "wx", flush: true, mode: 0o600 });
      fs.renameSync(tmp, profile);
    }
    if (safe(profile)?.isFile() && raw(profile).equals(before)) {
      for (const [file, hash] of added)
        if (safe(file)?.isFile() && (await digest(file)) === hash)
          fs.unlinkSync(file);
      for (const dir of dirs.reverse())
        if (safe(dir)?.isDirectory() && !fs.readdirSync(dir).length)
          fs.rmdirSync(dir);
    }
    throw err;
  } finally {
    fs.rmSync(tmp, { force: true });
    if (pending) fs.rmSync(pending, { force: true });
    if (transaction) fs.rmSync(transaction.file, { force: true });
  }
}

type Library = {
  downloads: { artifact: Pin & { path: string } };
  rules?: Array<{ action: string; os?: { name?: string; arch?: string } }>;
};
function libraries(items: Library[]) {
  const files = new Map<string, Pin>();
  for (const l of items) {
    let allowed = !l.rules;
    for (const r of l.rules ?? []) {
      if (r.os?.name && r.os.name !== (win ? "windows" : "osx")) continue;
      if (
        r.os?.arch &&
        r.os.arch !== (process.arch === "arm64" ? "arm64" : "x86_64")
      )
        continue;
      allowed = r.action === "allow";
    }
    if (!allowed) continue;
    const f = l.downloads.artifact,
      rel = "libraries/" + f.path;
    if (files.has(rel)) assert.equal(files.get(rel)?.sha1, f.sha1);
    files.set(rel, f);
  }
  return files;
}
async function idle(cwd: string, signal?: AbortSignal) {
  const command = win
    ? join(
        process.env.SystemRoot || "C:\\Windows",
        "System32",
        "WindowsPowerShell",
        "v1.0",
        "powershell.exe",
      )
    : "/bin/ps";
  const query =
    "Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object { $_.Name -in 'MinecraftLauncher.exe','GameLaunchHelper.exe','Minecraft.exe','java.exe','javaw.exe' } | ForEach-Object { $_.Name + ' ' + $_.CommandLine }";
  const { code, stdout } = await runProcess(
    command,
    win
      ? ["-NoProfile", "-NonInteractive", "-Command", query]
      : ["-ax", "-o", "command="],
    { cwd, signal, timeoutMs: 20000 },
  );
  if (code || launcherBusy(stdout)) throw Error("LAUNCHER_BUSY");
}
export function launcherBusy(list: string) {
  return /^(?:MinecraftLauncher|GameLaunchHelper|Minecraft)\.exe\b|net\.minecraft\.client\.main\.Main|--launchTarget\s+(?:forgeclient|neoforgeclient)|Minecraft Launcher\.app\//im.test(
    list,
  );
}
const generated = [nf + "client.jar", client + "srg.jar", client + "extra.jar"];
async function playMissing(b: Binding, clientPin: Pin, signal?: AbortSignal) {
  const root = b.launcherRoot;
  if (b.phase === "planned") return ["NeoForge launcher profile and instance"];
  const missing: string[] = [];
  if (!safe(b.modInstallDir)?.isDirectory())
    missing.push("instance mods/ directory");
  const bytes = raw(pathFor(root, version + ".json"));
  if (sha(bytes) !== neoForgePins.versionManifestSha256)
    throw new RuntimeIssue(
      "VERSION_CONFLICT",
      loaderLabel,
      `The file ${version}.json in the launcher root conflicts with the pinned version.`,
      "Review the existing launcher version with the player before retrying.",
    );
  const required = libraries(parse(bytes).libraries);
  required.set(version + ".jar", clientPin);
  required.set(nf + "universal.jar", {
    ...neoForgePins.universal,
    url: "",
  });
  for (const [p, f] of required) {
    const file = pathFor(root, p);
    if (!safe(file)) missing.push(basename(p));
    else if (!(await valid(file, f, signal))) throw existingFileConflict(p);
  }
  const { current, legacy } = runtimePlayReceiptPaths(
    { minecraft, neoforge },
    root,
  );
  const receipt = [current, legacy].find((file) => safe(file));
  const hashes = receipt ? parse(raw(receipt)) : {};
  for (const p of generated) {
    const file = pathFor(root, p);
    if (!safe(file)) {
      missing.push(basename(p));
      continue;
    }
    if (!safe(file)?.isFile()) throw existingFileConflict(p);
    if (hashes[p]) {
      if ((await digest(file, "sha256", signal)) !== hashes[p])
        throw existingFileConflict(p);
    } else {
      if (
        (await digest(file, "sha256", signal)) !==
        neoForgePins.legacyGeneratedSha256[generated.indexOf(p)]
      )
        throw new RuntimeIssue(
          "UNVERIFIED_RUNTIME",
          loaderLabel,
          `The file ${p} in the launcher root could not be verified.`,
          "Review the existing launcher file with the player before retrying.",
        );
    }
  }
  return missing;
}

// DOWNLOAD_MOJMAPS overwrites its output. The installer instead checks its
// classpath for this resource before running the download processor.
export function installerArgs(file: string, stage: string) {
  const resources = "mapping-input";
  const destination = join(
    stage,
    resources,
    "maven",
    "minecraft",
    minecraft,
    "client_mappings.txt",
  );
  fs.mkdirSync(dirname(destination), { recursive: true });
  // Move only the verified staging copy. Never put Launcher files on the classpath.
  fs.renameSync(pathFor(stage, client + "mappings.txt"), destination);
  return [
    "-cp",
    [relative(stage, file), resources].join(delimiter),
    "net.minecraftforge.installer.SimpleInstaller",
    "--installClient",
    stage,
  ];
}

export async function play(
  cwd: string,
  install: boolean,
  signal?: AbortSignal,
  report?: RuntimeReport,
) {
  signal?.throwIfAborted();
  const { binding: b, launcherVersion } = checkGamePathsWithVersion(cwd);
  assertVanillaClientPin(launcherVersion);
  const root = b.launcherRoot;
  const clientPin = { ...launcherVersion.client, url: "" };
  report?.record(`Minecraft ${minecraft} client`, "launcher");
  const java = await resolveJava(root, false, install, signal, report).catch(
    (error: unknown) => {
      if (!(error instanceof Error && error.message === "JAVA_21_MISSING"))
        throw error;
    },
  );
  const missing = await playMissing(b, clientPin, signal);
  if (!missing.length) report?.record(loaderLabel, "launcher");
  if (!java) missing.unshift(`Java ${sdkMajor}`);
  assertGameBinding(cwd, b);
  if (!missing.length || !install || !java) return missing;
  await idle(root, signal);
  const interrupted = recovery(cwd, b);
  if (interrupted) {
    const pendingMissing = await playMissing(
      {
        ...b,
        phase: "actual",
        modInstallDir: interrupted.staged
          ? join(interrupted.stage, "mods")
          : b.modInstallDir,
      },
      clientPin,
      signal,
    );
    if (pendingMissing.length) return pendingMissing;
    await idle(root, signal);
    signal?.throwIfAborted();
    assert.deepEqual(checkGamePaths(cwd), b);
    completeRecovery(cwd, b, () => activateBinding(cwd, b));
    report?.record(loaderLabel, "launcher");
    if (interrupted.staged) report?.created.push("Independent game instance");
    if (interrupted.phase === "before")
      report?.created.push("Launcher profile: " + profileName);
    return [];
  }
  const { bootstrap } = layout();
  const { neoforge: pin } = loadRuntimeLock().artifacts;
  const file = join(bootstrap, pin.name);
  const installer = await download(file, pin, signal, installerLabel);
  report?.record(installerLabel, installer.source);
  const zip = openZip(file),
    profile = parse(zip.read("install_profile.json")),
    ver = parse(zip.read("version.json"));
  const inputs = libraries([...profile.libraries, ...ver.libraries]);
  inputs.set(client + "mappings.txt", developmentDownload("client_mappings"));
  const stage = fs.mkdtempSync(join(bootstrap, "play-"));
  try {
    const materialize = async (rel: string, f: Pin) => {
      const local = pathFor(root, rel),
        temp = pathFor(stage, rel);
      fs.mkdirSync(dirname(temp), { recursive: true });
      let src = local;
      let source: Source = "launcher";
      if (!(await valid(local, f, signal))) {
        src = pathFor(bootstrap, "cache/" + rel);
        const result = await download(src, f, signal, basename(rel));
        source = result.source === "cache" ? "play" : "download";
      }
      if (rel === client + "mappings.txt") report?.record("Client mappings", source);
      else if (rel === "libraries/" + neoForgePins.binaryPatcher.file)
        report?.record("Binary patcher", source);
      else report?.record("NeoForge libraries", source, 1);
      await fs.promises.copyFile(src, temp, fs.constants.COPYFILE_EXCL);
      assert(await valid(temp, f, signal));
    };
    const queue = [...inputs];
    const jobs = await Promise.allSettled(
      Array.from({ length: 6 }, async () => {
        while (queue.length) await materialize(...queue.shift()!);
      }),
    );
    for (const job of jobs) if (job.status === "rejected") throw job.reason;
    assertLauncherClientUnchanged(launcherVersion);
    const stagedClient = pathFor(stage, base + ".jar");
    fs.mkdirSync(dirname(stagedClient), { recursive: true });
    await fs.promises.copyFile(
      launcherVersion.clientJar,
      stagedClient,
      fs.constants.COPYFILE_EXCL,
    );
    assert(await valid(stagedClient, clientPin, signal));
    fs.copyFileSync(
      pathFor(root, base + ".json"),
      pathFor(stage, base + ".json"),
    );
    fs.writeFileSync(
      join(stage, "launcher_profiles.json"),
      JSON.stringify({ profiles: {}, settings: {}, version: 6 }),
    );
    const tmp = join(stage, "temp");
    fs.mkdirSync(tmp);
    const args = [
      "-Djava.awt.headless=true",
      "-Duser.language=en",
      "-Djava.io.tmpdir=" + tmp,
    ];
    if (win)
      args.push(
        "-Djavax.net.ssl.trustStoreType=Windows-ROOT",
        "-Djavax.net.ssl.trustStore=NONE",
      );
    const result = await runProcess(
      java.java,
      [...args, ...installerArgs(file, stage)],
      {
        cwd: stage,
        signal,
        timeoutMs: 900000,
        env: {
          ...process.env,
          TMP: tmp,
          TEMP: tmp,
          JAVA_HOME: java.javaHome,
          PATH: join(java.javaHome, "bin") + delimiter + process.env.PATH,
        },
      },
    ).catch((error: unknown) => {
      signal?.throwIfAborted();
      throw (
        runtimeFileIssue(error, installerLabel) ??
        new RuntimeIssue(
          "INSTALLER_FAILED",
          installerLabel,
          error instanceof Error && error.message === "Process timeout"
            ? "The installer timed out."
            : "Java could not run the installer.",
          `Check Java ${sdkMajor} and the installer environment before retrying.`,
          error,
        )
      );
    });
    if (
      result.code ||
      !(result.stdout + result.stderr).includes(
        "Successfully installed client into launcher.",
      )
    ) {
      const { diagnostic, next } = processDiagnostic(
        result.stderr + "\n" + result.stdout,
        result.code,
      );
      throw new RuntimeIssue(
        "INSTALLER_FAILED",
        installerLabel,
        diagnostic,
        next,
      );
    }
    const runtime = libraries(ver.libraries);
    runtime.set(nf + "universal.jar", inputs.get(nf + "universal.jar")!);
    fs.copyFileSync(join(stage, base + ".jar"), join(stage, version + ".jar"));
    runtime.set(version + ".jar", clientPin);
    const hashes = new Map<string, string>();
    for (const [rel, f] of runtime) {
      const src = pathFor(stage, rel);
      assert(await valid(src, f, signal));
      hashes.set(rel, await digest(src, "sha256", signal));
    }
    for (const rel of generated) {
      const src = pathFor(stage, rel);
      assert(openZip(src).names.length > 0);
      hashes.set(rel, await digest(src, "sha256", signal));
    }
    assert(
      raw(join(stage, version + ".json")).equals(zip.read("version.json")),
    );
    hashes.set(version + ".json", sha(zip.read("version.json")));
    const { current: receipt } = runtimePlayReceiptPaths(
      { minecraft, neoforge },
      root,
    );
    const review = async () => {
      await idle(root, signal);
      assert.deepEqual(checkGamePaths(cwd), b);
    };
    await review();
    safe(receipt);
    fs.mkdirSync(dirname(receipt), { recursive: true });
    let remaining: string[] = [];
    await publish(
      b,
      stage,
      hashes,
      review,
      async () => {
        remaining = await playMissing(
          { ...b, phase: "actual" },
          clientPin,
          signal,
        );
        if (remaining.length) throw Error("PLAY_MISSING");
        signal?.throwIfAborted();
        if (b.phase === "planned") activateBinding(cwd, b);
        else assert.deepEqual(checkGamePaths(cwd), b);
      },
      signal,
      receipt,
      cwd,
    ).catch((error: unknown) => {
      if (!(error instanceof Error && error.message === "PLAY_MISSING"))
        throw error;
    });
    if (!remaining.length && b.phase === "planned")
      report?.created.push("Independent game instance", "Launcher profile: " + profileName);
    return remaining;
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

export function completeRecovery(
  cwd: string,
  b: Binding,
  activate: () => void,
) {
  const pending = recovery(cwd, b)!;
  if (pending.staged) fs.renameSync(pending.stage, b.gameDir);
  if (pending.phase === "before") {
    const tmp = pending.profile + "." + randomUUID();
    fs.writeFileSync(tmp, pending.next, {
      flag: "wx",
      flush: true,
      mode: 0o600,
    });
    try {
      assert.equal(recovery(cwd, b)?.phase, "before");
      fs.renameSync(tmp, pending.profile);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }
  activate();
  fs.unlinkSync(pending.file);
}
