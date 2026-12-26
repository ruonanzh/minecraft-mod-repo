import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32 } from "node:zlib";
import { registerHooks } from "node:module";
import { openZip } from "../.pi/lib/zip.ts";
import { assertWritableSession } from "../.pi/lib/session.ts";
import { runProcess } from "../.pi/lib/proc.ts";
import { readRuntimeTargets } from "../.pi/lib/runtime-pins.ts";
import { download, digest } from "../.pi/lib/runtime-files.ts";
import {
  processDiagnostic,
  RuntimeIssue,
} from "../.pi/lib/runtime-diagnostics.ts";
function zip(parts) {
  const members = [];
  const directory = [];
  let offset = 0;
  for (const [path, xml] of Object.entries(parts)) {
    const name = Buffer.from(path);
    const data = Buffer.from(xml, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(33, 12); // 1980-01-01 in the ZIP date format.
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    local.copy(central, 6, 4, 28);
    central.writeUInt32LE(offset, 42);
    members.push(local, name, data);
    directory.push(central, name);
    offset += local.length + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(directory.length / 2, 8);
  end.writeUInt16LE(directory.length / 2, 10);
  end.writeUInt32LE(
    directory.reduce((length, member) => length + member.length, 0),
    12,
  );
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...members, ...directory, end]);
}
test("archive paths, bounds and CRC", () => {
  const buf = zip({ sample: "hello" });
  assert.equal(openZip(buf).read("sample").toString(), "hello");
  assert.throws(() => openZip(buf).read("sample", 4));
  assert.throws(() => openZip(zip({ "../bad": "x" })));
  buf[36] ^= 1;
  assert.throws(() => openZip(buf).read("sample"));
});
test("helper and missing session rejected", () => {
  const call = (entries) =>
    assertWritableSession({ sessionManager: { getEntries: () => entries } });
  call([]);
  assert.throws(() => call([{ type: "custom", customType: "game-helper" }]));
  assert.throws(() => assertWritableSession({}));
});
test("nonzero child and timeout", async () => {
  assert.equal(
    (
      await runProcess(process.execPath, ["-e", "process.exit(2)"], {
        cwd: tmpdir(),
      })
    ).code,
    2,
  );
  await assert.rejects(
    runProcess(process.execPath, ["-e", "setInterval(()=>{},1000)"], {
      cwd: tmpdir(),
      timeoutMs: 150,
    }),
    /timeout/i,
  );
});
test("verified download and reuse", async (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-runtime-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = join(root, "x");
  let n = 0;
  t.mock.method(globalThis, "fetch", async () => {
    n++;
    return new Response("abc");
  });
  const pin = {
    url: "https://libraries.minecraft.net/a",
    size: 3,
    sha1: "a9993e364706816aba3e25717850c26c9cd0d89d",
  };
  assert.equal((await download(file, pin)).source, "download");
  assert.equal((await download(file, pin)).source, "cache");
  assert.equal(n, 1);
  assert.equal(await digest(file, "sha1"), pin.sha1);
  await assert.rejects(download(join(root, "bad"), { ...pin, size: 1 }));
  assert.deepEqual(fs.readdirSync(root), ["x"]);
  await assert.rejects(download(file, pin, AbortSignal.abort()));
});

test("concurrent downloads reuse matching cache contents and preserve conflicts", async (t) => {
  const root = fs.realpathSync(
    fs.mkdtempSync(join(tmpdir(), "mc-runtime-concurrent-")),
  );
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const responses = [];
  t.mock.method(globalThis, "fetch", () => {
    const response = Promise.withResolvers();
    responses.push(response.resolve);
    return response.promise;
  });
  const pin = (text) => ({
    url: "https://libraries.minecraft.net/a",
    size: text.length,
    sha256: createHash("sha256").update(text).digest("hex"),
  });
  const options = { replaceInvalid: false };
  for (const [name, text] of [
    ["same", "abc"],
    ["conflict", "xyz"],
  ]) {
    const file = join(root, name);
    const first = download(file, pin("abc"), undefined, name, options);
    const second = download(file, pin(text), undefined, name, options);
    assert.equal(responses.length, 2);
    responses.shift()(new Response("abc"));
    const verified = await first;
    responses.shift()(new Response(text));
    if (name === "same") assert.deepEqual(await second, verified);
    else
      await assert.rejects(
        second,
        /cache entry already exists with different contents/i,
      );
    assert.equal(fs.readFileSync(file, "utf8"), "abc");
  }
  assert.deepEqual(fs.readdirSync(root).sort(), ["conflict", "same"]);
});
test("download failures identify the source and reject unverified files", async (t) => {
  const root = fs.mkdtempSync(join(tmpdir(), "mc-download-diagnostic-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const pin = {
    url: "https://libraries.minecraft.net/file?token=do-not-report",
    size: 3,
    sha1: "a9993e364706816aba3e25717850c26c9cd0d89d",
  };
  let failure;
  t.mock.method(globalThis, "fetch", async () => {
    if (failure instanceof Error) throw failure;
    return failure;
  });
  for (const [response, code, next] of [
    [
      new Response("token=do-not-report", { status: 403 }),
      "RUNTIME_DOWNLOAD_403",
      /network and proxy/i,
    ],
    [
      new Response("", { status: 404 }),
      "RUNTIME_DOWNLOAD_404",
      /stop.*unavailable/i,
    ],
    [
      new Response("", { status: 503 }),
      "RUNTIME_DOWNLOAD_503",
      /wait.*recover/i,
    ],
    [
      new Error("https://user:do-not-report@proxy"),
      "RUNTIME_DOWNLOAD_NETWORK",
      /network and proxy/i,
    ],
    [new Response("x"), "RUNTIME_SIZE", /pinned source/i],
    [new Response("xxxx"), "RUNTIME_SIZE", /pinned source/i],
    [new Response("xyz"), "RUNTIME_DIGEST", /pinned source/i],
  ]) {
    failure = response;
    await assert.rejects(download(join(root, "test.jar"), pin), (issue) => {
      assert.ok(issue instanceof RuntimeIssue);
      assert.equal(issue.code, code);
      assert.equal(issue.component, "test.jar");
      assert.match(issue.diagnostic, /libraries\.minecraft\.net/);
      assert.doesNotMatch(issue.diagnostic, /do-not-report/);
      assert.match(issue.next, next);
      return true;
    });
    assert.deepEqual(fs.readdirSync(root), []);
  }
});

test("process diagnostics retain recognized Gradle failure facts without copying logs", () => {
  const output = [
    "Execution failed for task ':createMinecraftArtifacts'.",
    "Could not GET 'https://maven.neoforged.net/library?token=hidden'. Received status code 403.",
    "Authorization: Bearer hidden",
    "PROXY='" + "hidden".repeat(1000) + "'",
  ].join("\n");
  const { diagnostic, next } = processDiagnostic(output, 1, [
    "prepareGameTestServerRun",
  ]);
  assert.match(
    diagnostic,
    /Gradle task createMinecraftArtifacts.*HTTP 403 for maven\.neoforged\.net/,
  );
  assert.doesNotMatch(diagnostic, /hidden|\n/);
  assert.ok(diagnostic.length < 180);
  assert.match(next, /network and proxy/);
  assert.match(
    processDiagnostic("java.io.IOException: No space left on device", 1).next,
    /Free space/,
  );
});

test("runtime results distinguish setup gaps, incomplete installs and internal errors", async (t) => {
  const runtime = new URL("../.pi/lib/runtime.ts?reports", import.meta.url);
  const state = Symbol.for("runtime-report-test");
  const key = JSON.stringify(Symbol.keyFor(state));
  const versions = Symbol.for("runtime-report-targets");
  const versionKey = JSON.stringify(Symbol.keyFor(versions));
  const pins = new URL("../.pi/lib/runtime-pins.ts", import.meta.url).href;
  const mock = (body) => ({
    url: "data:text/javascript," + encodeURIComponent(body),
    shortCircuit: true,
  });
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL === runtime.href) {
        if (specifier === "./runtime-play.ts")
          return mock(
            `export const play = (...args) => globalThis[Symbol.for(${key})](...args)`,
          );
        if (specifier === "./runtime-java.ts")
          return mock(`
            export const developmentPaths = () => {};
            export const developmentPrerequisites = (...args) => globalThis[Symbol.for(${key})](...args);
          `);
        if (specifier === "./game-paths.ts")
          return mock(`
            export class PathIssue extends Error {}
            export const launcherRepairNext = "";
            export const assertGameBinding = () => {};
          `);
        if (specifier === "./modlens.ts")
          return mock(`
            export const prepareModLens = () => {};
            export const modLensMissing = () => globalThis[Symbol.for(${versionKey})]
              ? [] : ["zod-fixture.tgz"];
          `);
        if (specifier === "./runtime-pins.ts")
          return mock(`
            import { readRuntimeTargets as original } from ${JSON.stringify(pins)};
            export const readRuntimeTargets = () => ({
              ...original(), ...globalThis[Symbol.for(${versionKey})]
            });
          `);
      }
      return next(specifier, context);
    },
  });
  t.after(() => {
    hooks.deregister();
    delete globalThis[state];
    delete globalThis[versions];
  });
  const { runRuntime } = await import(runtime);
  const check = async (install, mode = "play", target) =>
    (await runRuntime("", install, mode, undefined, target)).content[0].text;
  globalThis[state] = () => ["Java 21"];
  assert.match(
    await check(false),
    /^FAIL: RUNTIME_MISSING.*\nNEXT: For requested setup, run install_runtime with mode play\.$/,
  );
  assert.match(
    await check(true),
    /^FAIL: RUNTIME_INCOMPLETE.*Java 21.*\nNEXT: Inspect the named dependencies before retrying\.$/,
  );
  globalThis[state] = () => [];
  assert.equal(
    await check(false),
    "PASS: Check runtime (play) verified. Minecraft Java Edition 1.21.1, Java 21 and NeoForge 21.1.268 files are ready for the bound instance.",
  );
  assert.match(await check(true), /^PASS: Install runtime \(play\)/);
  globalThis[state] = (_cwd, _install, _signal, report) => {
    report?.record("Java 21", "launcher");
    report?.record("NeoForge installer", "download");
    report?.record("NeoForge libraries", "download", 2);
    report?.created.push("Independent game instance");
    return [];
  };
  const installed = await check(true);
  assert.match(installed, /Reused:\n- Java 21 \(Minecraft Launcher\)/);
  assert.match(installed, /Downloaded:\n- NeoForge installer\n- 2 NeoForge libraries/);
  assert.match(installed, /Created:\n- Independent game instance/);
  assert.doesNotMatch(installed, /NEXT:/);
  globalThis[state] = (_cwd, _signal, _install, report) => {
    report?.record("JDK 21", "system");
    report?.record("NeoForge MDK", "download");
    throw new RuntimeIssue("RUNTIME_DOWNLOAD_NETWORK", "Gradle", "Unavailable.", "Check network access.");
  };
  const partial = await check(true, "development");
  assert.match(partial, /^FAIL: RUNTIME_DOWNLOAD_NETWORK/);
  assert.match(partial, /Reused:\n- JDK 21 \(system\)/);
  assert.match(partial, /Downloaded:\n- NeoForge MDK\nFailed:\n- Gradle\nNEXT: Check network access\.$/);
  assert.doesNotMatch(partial, /NeoForge installer|Independent game instance/);
  globalThis[state] = (_cwd, _install, _signal, report) => {
    report?.record("Java 21", "cache");
    return [];
  };
  assert.match(await check(true), /Reused:\n- Java 21 \(local cache\)\nDownloaded:\n- None$/);
  assert.doesNotMatch(await check(false), /Reused:|Downloaded:/);
  globalThis[state] = () => ({ paths: {}, tools: {}, missing: [] });
  assert.match(
    await check(false, "development", "client"),
    /zod-fixture\.tgz.*\nNEXT:.*mode development and target client/,
  );
  assert.match(
    await check(true, "development", "client"),
    /^FAIL: RUNTIME_INCOMPLETE.*zod-fixture\.tgz/,
  );
  const { gradle, modLens, zod } = readRuntimeTargets();
  globalThis[versions] = {};
  assert.equal(
    await check(false, "development", "client"),
    `PASS: Check runtime (development/client) verified. Minecraft Java Edition 1.21.1, JDK 21, the pinned NeoForge MDK and Gradle Wrapper, and the Gradle ${gradle} distribution passed checks. ModLens ${modLens} and Zod ${zod} archives passed checks. The client needs a graphical desktop. Gradle may download other dependencies.`,
  );
  globalThis[versions] = { gradle: "test-gradle", modLens: "test-modlens", zod: "test-zod" };
  assert.match(
    await check(false, "development", "client"),
    /Gradle test-gradle .*ModLens test-modlens and Zod test-zod/,
  );
  delete globalThis[versions];
  globalThis[state] = () => {
    throw Object.assign(Error("secret"), {
      code: "EPERM",
      path: join("secret", "bootstrap", "file"),
    });
  };
  assert.match(
    await check(true),
    /^FAIL: RUNTIME_PERMISSION.*bootstrap.*\nNEXT: Restore access/,
  );
  assert.doesNotMatch(await check(true), /secret/);
  globalThis[state] = () => {
    throw Object.assign(Error("private file"), { code: "ENOSPC" });
  };
  assert.match(
    await check(true),
    /^FAIL: RUNTIME_DISK_SPACE.*\nNEXT: Free space/,
  );
  globalThis[state] = () => {
    throw Error("LAUNCHER_BUSY");
  };
  assert.match(
    await check(true),
    /^FAIL: LAUNCHER_BUSY.*\nNEXT: Close Minecraft and Minecraft Launcher/,
  );
  globalThis[state] = () => {
    throw Error("secret");
  };
  await assert.rejects(check(true), {
    message: "RUNTIME_ERROR: Runtime verification failed.",
  });
});
test("managed publication rolls back and preserves conflicts", async (t) => {
  const { publish } = await import("../.pi/lib/runtime-play.ts");
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-publish-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const stage = join(root, "stage"),
    gameDir = join(root, "game"),
    profileFile = "launcher_profiles.json";
  fs.mkdirSync(stage);
  fs.writeFileSync(join(stage, "jar"), "test");
  const files = new Map([["jar", await digest(join(stage, "jar"))]]);
  const binding = {
    launcherRoot: root,
    profileFile,
    gameDir,
    profileKey: "managed",
    versionId: "target",
    modInstallDir: join(gameDir, "mods"),
    phase: "planned",
  };
  const profile = join(root, profileFile),
    original = JSON.stringify({
      profiles: { keep: { name: "original" } },
      version: 6,
    });
  fs.writeFileSync(profile, original);
  const receipt = join(root, "receipt");
  fs.writeFileSync(receipt, "prior receipt");
  const apply = (finish) =>
    publish(binding, stage, files, () => {}, finish, undefined, receipt);
  await assert.rejects(
    apply(() => {
      throw Error("interrupt");
    }),
    /interrupt/,
  );
  assert.equal(fs.readFileSync(receipt, "utf8"), "prior receipt");
  assert.equal(fs.readFileSync(profile, "utf8"), original);
  assert.equal(fs.existsSync(gameDir), false);
  assert.equal(fs.existsSync(join(root, "jar")), false);
  fs.writeFileSync(join(root, "jar"), "conflict");
  await assert.rejects(apply(() => {}));
  assert.equal(fs.readFileSync(join(root, "jar"), "utf8"), "conflict");
  fs.unlinkSync(join(root, "jar"));
  await apply(() => {});
  assert.equal(JSON.parse(fs.readFileSync(receipt)).jar, files.get("jar"));
  const profiles = JSON.parse(fs.readFileSync(profile)).profiles;
  assert.equal(profiles.keep.name, "original");
  assert.equal(profiles.managed.gameDir, gameDir);
  assert.equal(fs.readFileSync(join(root, "jar"), "utf8"), "test");
});

test("ignore unrelated Java, detect Windows and macOS game processes", async () => {
  const { launcherBusy } = await import("../.pi/lib/runtime-play.ts");
  assert.equal(launcherBusy("java.exe GradleDaemon\njavaw.exe IDE"), false);
  for (const command of [
    "MinecraftLauncher.exe --foo",
    "/Applications/Minecraft Launcher.app/Contents/MacOS/launcher",
    "javaw.exe --launchTarget forgeclient",
    "java net.minecraft.client.main.Main",
  ])
    assert.ok(launcherBusy(command));
});
test("runtime extensions load and refuse writes without a writable session", async (t) => {
  const { importTestExtension } = await import("./extension-test-stubs.mjs");
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-load-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ctx = {
    cwd: root,
    sessionManager: {
      getEntries: () => [{ type: "custom", customType: "game-helper" }],
    },
  };
  const tools = {};
  for (const action of ["check", "install"]) {
    const mod = await importTestExtension(
      new URL("../.pi/extensions/runtime-" + action + ".ts", import.meta.url)
        .href,
    );
    mod.default({ registerTool: (tool) => (tools[tool.name] = tool) });
  }
  for (const mode of ["play", "development"]) {
    const result = await tools.check_runtime.execute(
      "",
      { mode },
      undefined,
      undefined,
      ctx,
    );
    assert.equal(result.details.ok, false);
    assert.match(result.content[0].text, /FAIL:.*\nNEXT:/);
    await assert.rejects(
      tools.install_runtime.execute("", { mode }, undefined, undefined, ctx),
      /READ_ONLY/,
    );
  }
  assert.deepEqual(fs.readdirSync(root), []);
});
test("JRE does not satisfy JDK checks", async (t) => {
  const { java21 } = await import("../.pi/lib/runtime-java.ts");
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-java-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(join(root, "bin"));
  const touch = (name) =>
    fs.writeFileSync(
      join(root, "bin", name + (process.platform === "win32" ? ".exe" : "")),
      fs.readFileSync(process.execPath).subarray(0, 4096),
      { mode: 0o755 },
    );
  touch("java");
  fs.writeFileSync(join(root, "release"), 'JAVA_VERSION="21.0.13"');
  assert.ok(java21(root, false));
  assert.equal(java21(root, true), undefined);
  for (const name of ["javac", "jar", "javap"]) touch(name);
  assert.ok(java21(root, true));
  fs.writeFileSync(join(root, "release"), 'JAVA_VERSION="21"\nOS_ARCH="s390x"');
  assert.equal(java21(root, true), undefined);
  fs.writeFileSync(join(root, "release"), 'JAVA_VERSION="21"\nOS_NAME="Other"');
  assert.equal(java21(root, true), undefined);
  fs.writeFileSync(join(root, "release"), 'JAVA_VERSION="21"');
  fs.truncateSync(
    join(root, "bin", process.platform === "win32" ? "javac.exe" : "javac"),
    0,
  );
  assert.equal(java21(root, true), undefined);
  fs.writeFileSync(join(root, "release"), 'JAVA_VERSION="25"');
  assert.equal(java21(root, true), undefined);
});

test("private Temurin caches distinguish builds while retaining a matching legacy install", async (t) => {
  const root = fs.realpathSync(
    fs.mkdtempSync(join(tmpdir(), "mc-temurin-build-")),
  );
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const javaHome = process.env.JAVA_HOME;
  t.after(() => {
    if (javaHome === undefined) delete process.env.JAVA_HOME;
    else process.env.JAVA_HOME = javaHome;
  });
  const targets = readRuntimeTargets();
  const [patch, build] = targets.temurin.split("+");
  const followingBuild = `${patch}+${Number(build) + 1}`;
  const bootstrap = join(root, "bootstrap");
  const key = process.platform + "-" + process.arch;
  const privateHome = (version) => {
    const dir = join(bootstrap, `temurin-${version}-${key}`);
    return process.platform === "win32" ? dir : join(dir, "Contents", "Home");
  };
  const makeJava = (home, fullVersion) => {
    fs.mkdirSync(join(home, "bin"), { recursive: true });
    const release = [`JAVA_VERSION="${patch}"`];
    if (fullVersion) release.push(`JAVA_RUNTIME_VERSION="${fullVersion}-LTS"`);
    fs.writeFileSync(join(home, "release"), release.join("\r\n"));
    fs.writeFileSync(
      join(home, "bin", process.platform === "win32" ? "java.exe" : "java"),
      fs.readFileSync(process.execPath).subarray(0, 4096),
      { mode: 0o755 },
    );
    return home;
  };
  const legacy = makeJava(privateHome(patch), targets.temurin);
  const installed = makeJava(join(root, "local-java"));
  process.env.JAVA_HOME = installed;

  async function runtime(temurin) {
    const variant = new URL(
      `../.pi/lib/runtime-java.ts?temurin=${encodeURIComponent(temurin)}`,
      import.meta.url,
    );
    const pins = new URL("../.pi/lib/runtime-pins.ts", import.meta.url).href;
    const mock = (body) => ({
      url: "data:text/javascript," + encodeURIComponent(body),
      shortCircuit: true,
    });
    const hooks = registerHooks({
      resolve(specifier, context, next) {
        if (context.parentURL === variant.href) {
          if (specifier === "./runtime-layout.ts")
            return mock(
              `export const runtimeBuildRoot = () => ${JSON.stringify(root)};`,
            );
          if (specifier === "./runtime-pins.ts")
            return mock(`export {runtimeArtifactSpecs, loadRuntimeLock} from ${JSON.stringify(pins)};
              export const readRuntimeTargets = () => (${JSON.stringify({ ...targets, temurin })});`);
          if (specifier === "./proc.ts")
            return mock(
              `export const runProcess = async () => ({code: 0, stdout: "openjdk ${patch}", stderr: ""});`,
            );
        }
        return next(specifier, context);
      },
    });
    try {
      return await import(variant);
    } finally {
      hooks.deregister();
    }
  }

  const original = await runtime(targets.temurin);
  const sources = [];
  assert.equal(
    (await original.resolveJava(root, false, false, undefined, {
      record: (...entry) => sources.push(entry),
    })).javaHome,
    legacy,
  );
  assert.deepEqual(sources, [["Java 21", "cache"]]);
  const upgraded = await runtime(followingBuild);
  assert.equal(
    (await upgraded.resolveJava(root, false, false)).javaHome,
    installed,
  );
  const current = makeJava(privateHome(followingBuild), followingBuild);
  assert.equal(
    (await upgraded.resolveJava(root, false, false)).javaHome,
    current,
  );
  assert.equal(
    (await original.resolveJava(root, false, false)).javaHome,
    legacy,
  );
});

test("abort before publication keeps prior launcher bytes", async (t) => {
  const { publish } = await import("../.pi/lib/runtime-play.ts");
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-interrupt-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const stage = join(root, "stage"),
    gameDir = join(root, "game"),
    profileFile = "launcher_profiles.json";
  fs.mkdirSync(stage);
  fs.writeFileSync(join(stage, "jar"), "test");
  const files = new Map([["jar", await digest(join(stage, "jar"))]]);
  const binding = {
    launcherRoot: root,
    profileFile,
    gameDir,
    profileKey: "managed",
    versionId: "target",
    modInstallDir: join(gameDir, "mods"),
    phase: "planned",
  };
  const profile = join(root, profileFile),
    initial = JSON.stringify({ profiles: {}, version: 6 });
  fs.writeFileSync(profile, initial);
  const ctrl = new AbortController();
  await assert.rejects(
    publish(
      binding,
      stage,
      files,
      () => ctrl.abort(),
      () => assert.fail(),
      ctrl.signal,
    ),
    { name: "AbortError" },
  );
  assert.equal(fs.readFileSync(profile, "utf8"), initial);
  assert.equal(fs.existsSync(join(root, "jar")), false);
  assert.equal(fs.existsSync(gameDir), false);
});

test("recover only matching workspace, profile and instance after hard exit", async (t) => {
  const { recovery } = await import("../.pi/lib/runtime-recovery.ts");
  const { completeRecovery } = await import("../.pi/lib/runtime-play.ts");
  const { runProcess } = await import("../.pi/lib/proc.ts");
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-recovery-")));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  const gameDir = join(root, "gamer-agent-1.21.1"),
    profileFile = "launcher_profiles.json";
  const binding = {
    launcherRoot: root,
    profileFile,
    gameDir,
    profileKey: "gamer-agent-neoforge-1211",
    versionId: "neoforge-21.1.268",
    modInstallDir: join(gameDir, "mods"),
    phase: "planned",
    managed: true,
  };
  const profile = join(root, profileFile),
    initial = JSON.stringify({ profiles: {}, version: 6 });
  fs.writeFileSync(profile, initial);
  const url = new URL("../.pi/lib/runtime-play.ts", import.meta.url);
  const code =
    "import {publish} from " +
    JSON.stringify(url.href) +
    ";await publish(" +
    JSON.stringify(binding) +
    ",process.cwd(),new Map(),()=>{},()=>process.exit(19),undefined,undefined,process.cwd())";
  assert.equal(
    (
      await runProcess(process.execPath, ["--input-type=module", "-e", code], {
        cwd: root,
      })
    ).code,
    19,
  );
  assert.equal(recovery(root, binding).phase, "after");
  assert.equal(recovery(gameDir, binding), undefined);
  fs.writeFileSync(profile, initial);
  assert.equal(recovery(root, binding).phase, "before");
  fs.writeFileSync(profile, initial + " ");
  assert.throws(() => recovery(root, binding));
  fs.writeFileSync(profile, initial);
  fs.renameSync(gameDir, gameDir + "-prior");
  fs.mkdirSync(binding.modInstallDir, { recursive: true });
  assert.throws(() => recovery(root, binding));
  fs.renameSync(gameDir, gameDir + "-other");
  fs.renameSync(gameDir + "-prior", gameDir);
  let activated = false;
  completeRecovery(root, binding, () => {
    activated = true;
  });
  assert.equal(activated, true);
  assert.equal(recovery(root, binding), undefined);
  assert.equal(
    JSON.parse(fs.readFileSync(profile)).profiles[binding.profileKey].gameDir,
    gameDir,
  );
  assert.throws(() => completeRecovery(root, binding, () => assert.fail()));
});
test("actual instance has digest evidence at first post-link interruption", async (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-post-link-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const stage = join(root, "stage"),
    receipt = join(root, "receipt");
  fs.mkdirSync(stage);
  fs.writeFileSync(join(root, "profile"), "{}");
  fs.writeFileSync(join(stage, "generated.jar"), "test");
  const binding = {
    launcherRoot: root,
    profileFile: "profile",
    phase: "actual",
    modInstallDir: join(root, "mods"),
  };
  const hash = await digest(join(stage, "generated.jar"));
  const url = new URL("../.pi/lib/runtime-play.ts", import.meta.url);
  const code =
    "import {publish} from " +
    JSON.stringify(url.href) +
    ";await publish(" +
    JSON.stringify(binding) +
    ",'stage',new Map([['generated.jar','" +
    hash +
    "']]),()=>process.exit(23),()=>{},undefined,'receipt')";
  assert.equal(
    (
      await runProcess(process.execPath, ["--input-type=module", "-e", code], {
        cwd: root,
      })
    ).code,
    23,
  );
  assert.equal(
    JSON.parse(fs.readFileSync(receipt))["generated.jar"],
    await digest(join(root, "generated.jar")),
  );
});
test("launcher selection and PATH do not add executable Java candidates", async () => {
  const { candidates } = await import("../.pi/lib/runtime-java.ts");
  const homes = candidates({
    PATH: join(tmpdir(), "other", "bin"),
    JAVA_HOME: join(tmpdir(), "selected"),
  });
  assert.ok(homes.includes(join(tmpdir(), "selected")));
  assert.ok(
    !homes.some(
      (home) =>
        home?.startsWith(join(tmpdir(), "runtime")) ||
        home === join(tmpdir(), "other"),
    ),
  );
});
test("development targets reject play mode and list uncached GameTest dependencies without writing", async (t) => {
  const { runRuntime } = await import("../.pi/lib/runtime.ts");
  const { gameTestMissing } = await import("../tools/game-test/runtime.ts");
  const dir = fs.mkdtempSync(join(tmpdir(), "mc-dev-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const target of ["client", "gametest"])
    await assert.rejects(
      runRuntime(dir, false, "play", undefined, target),
      /INVALID_TARGET/,
    );
  await assert.rejects(
    runRuntime(dir, false, "development", undefined, "unknown"),
    /INVALID_TARGET/,
  );
  assert(
    gameTestMissing(dir).some((s) =>
      s.includes("netty-transport-native-epoll"),
    ),
  );
  assert.deepEqual(fs.readdirSync(dir), []);
});
