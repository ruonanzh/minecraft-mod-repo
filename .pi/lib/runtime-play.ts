import fs from "node:fs";
import { prepare, recovery, profileBytes } from "./runtime-recovery.ts";
import { join, dirname, delimiter } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import assert from "node:assert/strict";
import { checkGamePaths, activateBinding, type Binding } from "./game-paths.ts";
import { digest, safe, download, valid, type Pin } from "./runtime-files.ts";
import { layout, resolveJava } from "./runtime-java.ts";
import { openZip } from "./zip.ts";
import { runProcess } from "./proc.ts";

const win = process.platform === "win32";
const target = "neoforge-21.1.268",
  base = "versions/1.21.1/1.21.1",
  version = "versions/" + target + "/" + target;
const client =
  "libraries/net/minecraft/client/1.21.1-20240808.144430/client-1.21.1-20240808.144430-";
const nf = "libraries/net/neoforged/neoforge/21.1.268/" + target + "-";
const installer = target + "-installer.jar";
const pin = {
  size: 6992416,
  url:
    "https://maven.neoforged.net/releases/net/neoforged/neoforge/21.1.268/" +
    installer,
  sha256: "6e9da1f350ab34b303ebdec2d446389bd176632d84b61f7ba52eb5a80086c8ff",
};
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
    if (!raw(profile).equals(before)) throw Error("PROFILE_CHANGED");
  };
  try {
    if (planned) {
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
        if ((await digest(to, "sha256", signal)) !== hash)
          throw Error("EXISTING_FILE_CONFLICT");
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
        fs.linkSync(staged, to);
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
    if (after && raw(profile).equals(after)) {
      fs.writeFileSync(tmp, before, { flag: "wx", flush: true, mode: 0o600 });
      fs.renameSync(tmp, profile);
    }
    if (raw(profile).equals(before)) {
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
async function vanilla(root: string, signal?: AbortSignal) {
  const v = parse(raw(join(root, base + ".json")));
  assert(
    v.downloads.client.sha1 === "30c73b1c5da787909b2f73340419fdf13b9def88" &&
      v.downloads.client_mappings.sha1 ===
        "2244b6f072256667bcd9a73df124d6c58de77992",
    "VANILLA_REQUIRED",
  );
  for (const [rel, f] of libraries(v.libraries))
    assert(await valid(pathFor(root, rel), f, signal), "VANILLA_REQUIRED");
  const index = pathFor(root, "assets/indexes/" + v.assetIndex.id + ".json");
  assert(await valid(index, v.assetIndex, signal), "VANILLA_REQUIRED");
  const assets = Object.values(parse(raw(index)).objects) as {
    hash: string;
    size: number;
  }[];
  assert(assets.length > 0, "VANILLA_REQUIRED");
  for (let i = 0; i < assets.length; i++) {
    if (i % 128 === 0) await new Promise((resolve) => setImmediate(resolve));
    signal?.throwIfAborted();
    const { hash, size } = assets[i];
    assert(/^[a-f0-9]{40}$/.test(hash));
    const s = safe(join(root, "assets", "objects", hash.slice(0, 2), hash));
    assert(s?.isFile() && s.size === size, "VANILLA_REQUIRED");
  }
  return v;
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
async function present(b: Binding, v: any, signal?: AbortSignal) {
  const root = b.launcherRoot;
  if (b.phase === "planned" || !safe(b.modInstallDir)?.isDirectory())
    return false;
  const bytes = raw(pathFor(root, version + ".json"));
  if (
    sha(bytes) !==
    "3d180620c5ece2972053feb3d05500f55bd3d06d46e48ea4fc31e445a2b5663e"
  )
    throw Error("VERSION_CONFLICT");
  const required = libraries(parse(bytes).libraries);
  required.set(version + ".jar", v.downloads.client);
  required.set(nf + "universal.jar", {
    url: "",
    size: 3565563,
    sha1: "f3e3e761291caa64274042cddc3ca65457a1a214",
  });
  for (const [p, f] of required)
    if (!(await valid(pathFor(root, p), f, signal))) return false;
  const receipt = join(
    layout().bootstrap,
    "installed-" + sha(Buffer.from(root)) + ".json",
  );
  const hashes = safe(receipt) ? parse(raw(receipt)) : {};
  for (const p of generated) {
    const file = pathFor(root, p);
    if (!safe(file)?.isFile()) return false;
    if (hashes[p]) {
      if ((await digest(file, "sha256", signal)) !== hashes[p])
        throw Error("EXISTING_FILE_CONFLICT");
    } else {
      // Only the locally verified 2026-12-16 pilot has no new receipt.
      const pilot = [
        "374997701b28d3c9374d5dd5fa8bdd96e4143a6786ccba660246b4451a0be23d",
        "a649bd3ce77f122d0f83ae1b37b4b303e662470f928b9bee5fbc76580805ffd4",
        "fd02f80f4eec9dfaa1714cb62595d013cbac03d52d19dd0623d1922b999c40b7",
      ];
      if (
        (await digest(file, "sha256", signal)) !== pilot[generated.indexOf(p)]
      )
        throw Error("UNVERIFIED_RUNTIME");
    }
  }
  return true;
}

export async function play(
  cwd: string,
  install: boolean,
  signal?: AbortSignal,
) {
  const b = checkGamePaths(cwd),
    root = b.launcherRoot;
  const v = await vanilla(root, signal).catch((error) => {
    signal?.throwIfAborted();
    if (error?.message === "REDIRECTED_RUNTIME_PATH") throw error;
    throw Error("VANILLA_REQUIRED", { cause: error });
  });
  const java = await resolveJava(root, false, install, signal);
  const ready = await present(b, v, signal);
  assert.deepEqual(checkGamePaths(cwd), b);
  if (ready) return;
  if (!install) throw Error("PLAY_MISSING");
  await idle(root, signal);
  const interrupted = recovery(cwd, b);
  if (interrupted) {
    assert(
      await present(
        {
          ...b,
          phase: "actual",
          modInstallDir: interrupted.staged
            ? join(interrupted.stage, "mods")
            : b.modInstallDir,
        },
        v,
        signal,
      ),
    );
    await idle(root, signal);
    signal?.throwIfAborted();
    assert.deepEqual(checkGamePaths(cwd), b);
    completeRecovery(cwd, b, () => activateBinding(cwd, b));
    return;
  }
  const { bootstrap } = layout(),
    file = join(bootstrap, installer);
  await download(file, pin, signal);
  const zip = openZip(file),
    profile = parse(zip.read("install_profile.json")),
    ver = parse(zip.read("version.json"));
  const inputs = libraries([...profile.libraries, ...ver.libraries]);
  inputs.set(client + "mappings.txt", v.downloads.client_mappings);
  inputs.set(base + ".jar", v.downloads.client);
  const stage = fs.mkdtempSync(join(bootstrap, "play-"));
  try {
    const materialize = async (rel: string, f: Pin) => {
      const local = pathFor(root, rel),
        temp = pathFor(stage, rel);
      fs.mkdirSync(dirname(temp), { recursive: true });
      let src = local;
      if (!(await valid(local, f, signal))) {
        src = pathFor(bootstrap, "cache/" + rel);
        await download(src, f, signal);
      }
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
    fs.copyFileSync(join(root, base + ".json"), join(stage, base + ".json"));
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
      [...args, "-jar", file, "--installClient", stage],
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
    );
    if (
      result.code ||
      !(result.stdout + result.stderr).includes(
        "Successfully installed client into launcher.",
      )
    )
      throw Error("INSTALLER_FAILED");
    const runtime = libraries(ver.libraries);
    runtime.set(nf + "universal.jar", inputs.get(nf + "universal.jar")!);
    fs.copyFileSync(join(stage, base + ".jar"), join(stage, version + ".jar"));
    runtime.set(version + ".jar", v.downloads.client);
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
    const receipt = join(
      bootstrap,
      "installed-" + sha(Buffer.from(root)) + ".json",
    );
    safe(receipt);
    const review = async () => {
      await idle(root, signal);
      assert.deepEqual(checkGamePaths(cwd), b);
    };
    await review();
    await publish(
      b,
      stage,
      hashes,
      review,
      async () => {
        assert(await present({ ...b, phase: "actual" }, v, signal));
        signal?.throwIfAborted();
        if (b.phase === "planned") activateBinding(cwd, b);
        else assert.deepEqual(checkGamePaths(cwd), b);
      },
      signal,
      receipt,
      cwd,
    );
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
