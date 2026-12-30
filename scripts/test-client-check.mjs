import { test } from "node:test";
import assert from "node:assert/strict";
import { scenario, verifiedRun } from "../.pi/lib/client-check-evidence.ts";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const args = [
  "--scenario",
  "waystation-lamp",
  "--block",
  "demo:lamp",
  "--recipe",
  "demo:craft",
  "--light",
];
test("both lamp settings and title label", () => {
  for (const n of [10, 15])
    assert.equal(scenario([...args, String(n)]).light, n);
  assert.equal(
    scenario(["--scenario", "title-clock", "--label", "Test"]).label,
    "Test",
  );
});
test("unknown scene cannot pass", () => {
  for (const a of [
    [],
    ["--scenario", "bad"],
    [...args, "16"],
    [...args, "15", "--light", "10"],
  ])
    assert.throws(() => scenario(a));
});
test("reject empty or linked preview", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "check-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  await assert.rejects(verifiedRun(root, "0".repeat(64)));
  fs.symlinkSync(root, path.join(root, ".preview"), "junction");
  await assert.rejects(verifiedRun(root, "0".repeat(64)), /UNSAFE/);
});
import { digest, evaluate } from "../.pi/lib/client-check-evidence.ts";
test("install rechecks source, screenshot hashes and report", async (t) => {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "client-")),
  );
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const runId = "20261215T171532773Z-3a0a10fe";
  const folder = path.join(root, ".preview", "client-check", runId);
  for (const d of ["mods", "logs", "evidence"])
    fs.mkdirSync(path.join(folder, d), { recursive: true });
  const save = (file, data) => fs.writeFileSync(path.join(folder, file), data);
  const jar = "demo.jar";
  const data = Buffer.from("test jar");
  const sha256 = digest(data);
  save("mods/" + jar, data);
  const args = ["--scenario", "title-clock", "--label", "Demo"];
  const plan = scenario(args);
  const context = {
    scenario: plan.id,
    runId,
    sha256,
    exit: 0,
    control: "normal",
  };
  const input = {
    ...context,
    ...plan,
    args,
    jar,
    version: "2",
    minecraft: "1.21.1",
    neoforge: "21.1.268",
  };
  save("scenario.json", JSON.stringify(input));
  save("process.json", JSON.stringify(context));
  save(
    "logs/latest.log",
    "[Pi menu check] " +
      runId +
      " PASS\nStopping!\n" +
      "[Demo] Clock ON\n[Demo] Clock OFF\n".repeat(2),
  );
  const observations = plan.steps.map((step, i) => {
    const o = { step, pass: true };
    if (i === 0)
      Object.assign(o, {
        sha256,
        loadedFrom: path.join(folder, "mods", jar),
        loader: input.neoforge,
        minecraft: input.minecraft,
        modVersion: input.version,
      });
    if (["click-label", "click-clock", "open-mods", "back"].includes(step))
      o.accepted = true;
    if (step === "advance") o.deltaSeconds = 1;
    if (["label", "clock", "advance", "still-on", "mods"].includes(step)) {
      const png = String(i + 1).padStart(2, "0") + "-" + step + ".png";
      const bytes = Buffer.alloc(1200, i);
      Buffer.from("89504e470d0a1a0a", "hex").copy(bytes);
      bytes.writeUInt32BE(1000, 16);
      bytes.writeUInt32BE(570, 20);
      save("evidence/" + png, bytes);
      Object.assign(o, {
        png,
        pngSha256: digest(bytes),
        size: [1000, 570],
        screen: step === "mods" ? "ModListScreen" : "TitleScreen",
        matches: 1,
        colorPixels: 8,
        color: step === "label" ? "yellow" : "aqua",
        text: step === "label" ? "Demo" : "10:22:33",
      });
    }
    return o;
  });
  const report = {
    scenario: input.id,
    runId,
    status: "PASS",
    passed: 16,
    expected: 16,
    observations,
  };
  save("report.json", JSON.stringify(report));
  save("verdict.json", JSON.stringify(evaluate(folder, sha256)));
  assert.equal(await verifiedRun(root, sha256), runId);
  await assert.rejects(verifiedRun(root, "0".repeat(64)));
  save("mods/" + jar, "changed");
  await assert.rejects(verifiedRun(root, sha256), /JAR_CHANGED/);
  save("mods/" + jar, data);
  save("report.json", JSON.stringify({ ...report, note: "changed" }));
  await assert.rejects(verifiedRun(root, sha256), /EVIDENCE_CHANGED/);
  save("report.json", JSON.stringify(report));
  save("evidence/" + observations[1].png, "bad");
  await assert.rejects(verifiedRun(root, sha256), /BAD_PNG/);
});
test("behavior requires distinct named checks and rejects mixed plans", () => {
  const base = ["--scenario", "behavior"];
  const checks = ["--check", "before", "--check", "after.count"];
  assert.deepEqual(scenario([...base, ...checks]), {
    id: "behavior",
    checks: ["before", "after.count"],
    worldPreset: "flat",
    seed: "314159",
    generateStructures: false,
  });
  for (const extra of [
    [],
    ["--check", ""],
    [...checks, ...checks],
    [...checks, "--light", "10"],
    [...checks, ...base],
  ])
    assert.throws(() => scenario([...base, ...extra]));
});
test("behavior can select a fresh normal or flat world with an exact Java seed", () => {
  const base = ["--scenario", "behavior", "--check", "site"];
  const preset = (...options) => scenario([...base, ...options]);
  assert.deepEqual(preset("--world", "normal", "--seed", "123"), {
    id: "behavior",
    checks: ["site"],
    worldPreset: "normal",
    seed: "123",
    generateStructures: true,
  });
  const control = preset(
    "--no-structures",
    "--seed",
    "123",
    "--world",
    "normal",
  );
  assert.equal(control.generateStructures, false);
  assert.equal(control.worldPreset, "normal");
  assert.equal(control.seed, "123");
  assert.equal(preset("--no-structures").generateStructures, false);
  assert.throws(() => preset("--no-structures", "--no-structures"));
  assert.equal(preset("--world", "normal").seed, "314159");
  assert.equal(preset("--seed", "0").worldPreset, "flat");
  assert.equal(preset("--seed=-123", "--world=normal").seed, "-123");
  for (const seed of ["0", "-9223372036854775808", "9223372036854775807"])
    assert.equal(preset("--seed", seed, "--world", "flat").seed, seed);
  for (const seed of [
    "",
    "1.5",
    "0x2",
    "9223372036854775808",
    "-9223372036854775809",
  ])
    assert.throws(() => preset("--seed", seed), /INVALID_SEED/);
  assert.throws(() => preset("--world", "bogus"), /INVALID_WORLD/);
  assert.throws(() => preset("--world", "normal", "--world", "flat"));
  assert.throws(() => preset("--seed", "1", "--seed", "2"));
  assert.throws(() => preset("--seed=1", "--seed=2"));
  assert.throws(() => preset("--world=normal", "--world=flat"));
  assert.throws(() => scenario([...args, "15", "--world", "normal"]));
  assert.throws(() =>
    scenario(["--scenario", "title-clock", "--label", "x", "--seed", "2"]),
  );
});
test("installation binds the current behavior, required checks and latest run", async (t) => {
  const { project } = await import("./mod-artifact-fixture.mjs");
  const { mod: root, build, cwd } = project(t);
  build();
  const { inspectArtifact } = await import("../.pi/lib/mod-artifacts.ts");
  const artifact = inspectArtifact(root);
  const preview = path.join(root, ".preview"),
    parent = path.join(preview, "client-check");
  const jar = path.basename(artifact.jar),
    sha256 = artifact.jarSha256,
    source = "class Behavior {}";
  const args = [
    "--scenario",
    "behavior",
    "--check",
    "left",
    "--check",
    "right",
  ];
  function make(
    runId,
    params,
    source = "class Behavior {}",
    folder = path.join(parent, runId),
  ) {
    const save = (file, data) => {
      const p = path.join(folder, file);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(
        p,
        typeof data === "string" ? data : JSON.stringify(data),
      );
    };
    const unified = path.basename(folder) === "client";
    const input = {
      ...(unified ? { hidden: true } : {}),
      ...scenario(params),
      args: params,
      runId,
      jar,
      sha256,
      behaviorSha256: digest(Buffer.from(source)),
      control: "normal",
      minecraft: "1.21.1",
      neoforge: "21.1.268",
      ...artifact.binding,
    };
    const world = "Check-" + runId.slice(-8);
    save("Behavior.java", source);
    fs.writeFileSync(path.join(preview, "Behavior.java"), source);
    fs.mkdirSync(path.join(folder, "mods"));
    fs.copyFileSync(artifact.jar, path.join(folder, "mods", jar));
    save("scenario.json", input);
    if (unified) save("mods/pi-check-helper.jar", "helper");
    save("process.json", {
      ...(unified ? { helperSha256: digest(Buffer.from("helper")) } : {}),
      runId,
      sha256,
      scenario: "behavior",
      scenarioSha256: digest(Buffer.from(JSON.stringify(input))),
      exit: 0,
      control: "normal",
    });
    save(
      "logs/latest.log",
      "[Behavior check] " + runId + " PASS frames=0 All dimensions are saved",
    );
    save("saves/" + world + "/level.dat", "a".repeat(200));
    save("report.json", {
      ...input,
      world,
      status: "PASS",
      loadedFrom: path.join(folder, "mods", jar),
      sessions: 1,
      inputs: [],
      frames: [],
      checks: input.checks.map((name, tick) => ({
        name,
        tick,
        session: 1,
        actual: tick,
        expected: tick,
      })),
    });
    save("verdict.json", evaluate(folder, sha256));
  }
  const first = "20261215T171532773Z-3a0a10fe";
  make(first, args);
  assert.equal(await verifiedRun(root, sha256), first);
  const folder = path.join(parent, first),
    planPath = path.join(folder, "scenario.json");
  const plan = JSON.parse(fs.readFileSync(planPath));
  for (const key of [
    "side",
    "mod",
    "version",
    "dependenciesSha256",
    "toolchainSha256",
    "inputSha256",
  ]) {
    fs.writeFileSync(planPath, JSON.stringify({ ...plan, [key]: "fake" }));
    assert.throws(() => evaluate(folder, sha256));
  }
  fs.writeFileSync(planPath, JSON.stringify(plan));
  fs.appendFileSync(path.join(folder, "Behavior.java"), "x");
  await assert.rejects(verifiedRun(root, sha256));
  fs.writeFileSync(path.join(folder, "Behavior.java"), source);
  fs.writeFileSync(
    path.join(folder, "verdict.json"),
    JSON.stringify({ scenario: "behavior", sha256, status: "FAIL" }),
  );
  const { runTest } = await import("../tools/mod-dev/test.ts");
  const retry = ["--scenario", "behavior", "--check", "renamed"];
  await assert.rejects(
    runTest(cwd, path.basename(root), retry),
    /UNVERIFIED.*left, right.*original IDs/,
  );
  assert.deepEqual(fs.readdirSync(parent), [first]);
  const { requirePreviousChecks } =
    await import("../.pi/lib/client-check-evidence.ts");
  requirePreviousChecks(root, "0".repeat(64), scenario(retry));
  requirePreviousChecks(root, sha256, scenario(args));
  make("20261215T171532773Z-4a0a10fe", args.slice(0, -2));
  await assert.rejects(
    verifiedRun(root, sha256),
    /UNVERIFIED.*right.*original IDs/,
  );
  make("20261215T171532773Z-5a0a10fe", args);
  fs.writeFileSync(path.join(preview, "Behavior.java"), "changed");
  await assert.rejects(verifiedRun(root, sha256), /EVIDENCE_CHANGED/);
  make("20261215T171532774Z-3a0a10fe", args.slice(0, -2));
  await assert.rejects(verifiedRun(root, sha256), /UNVERIFIED/);
  const revised = "20261215T171532774Z-4a0a10fe";
  make(revised, args.slice(0, -2), "class Behavior { /* revised */ }");
  await assert.rejects(verifiedRun(root, sha256), /UNVERIFIED/);
  const corrected = "20261215T171532774Z-5a0a10fe";
  make(corrected, args, "class Behavior { /* corrected */ }");
  assert.equal(await verifiedRun(root, sha256), corrected);
  const evidence = await import("../.pi/lib/test-evidence.ts");
  await assert.rejects(evidence.verifiedRun(root, sha256), /NO_MATCHING_TEST/);
  const runs = path.join(preview, "test-runs");
  fs.mkdirSync(path.join(runs, "20261215T171532776Z-00000000"), {
    recursive: true,
  });
  await assert.rejects(evidence.verifiedRun(root, sha256), /TEST_INCOMPLETE/);
  const id = "20261215T171532777Z-00000000",
    dir = path.join(runs, id);
  make(id, args, source, path.join(dir, "client"));
  const request = await evidence.testPlan(root, id, args);
  const save = (file, data) =>
    fs.writeFileSync(path.join(dir, file + ".json"), JSON.stringify(data));
  save("plan", request);
  save("verdict", await evidence.summarize(root, request));
  assert.equal(await evidence.verifiedRun(root, sha256), id);
  await assert.rejects(
    evidence.verifiedRun(root, "0".repeat(64)),
    /JAR_CHANGED/,
  );
  const helper = path.join(dir, "client/mods/pi-check-helper.jar");
  fs.writeFileSync(helper, "changed");
  await assert.rejects(evidence.verifiedRun(root, sha256), /HELPER_CHANGED/);
  fs.writeFileSync(helper, "helper");
  save("plan", { ...request, toolsSha256: "changed" });
  await assert.rejects(evidence.verifiedRun(root, sha256), /STALE_TEST_PLAN/);
  save("plan", request);
  const normal = ["--world", "normal", "--seed", "123"];
  for (const [suffix, flags, enabled] of [
    ["1", normal, true],
    ["2", [...normal, "--no-structures"], false],
    ["3", [], false],
  ]) {
    const round = "20261215T171532777Z-0000000" + suffix;
    const folder = path.join(runs, round);
    const sameChecks = [...args, ...flags];
    make(round, sameChecks, source, path.join(folder, "client"));
    const plan = await evidence.testPlan(root, round, sameChecks);
    fs.writeFileSync(path.join(folder, "plan.json"), JSON.stringify(plan));
    const { client } = await evidence.summarize(root, plan);
    assert.equal(client.generateStructures, enabled);
    assert.equal(client.worldPreset, flags.length ? "normal" : "flat");
    assert.equal(client.seed, flags.length ? "123" : "314159");
  }
  const nextId = "20261215T171532778Z-00000000";
  const hidden = await evidence.testPlan(root, nextId, [
    "--client",
    "--offline",
    "--world",
    "normal",
    "--seed",
    "-5678901234567890123",
    "--no-structures",
    ...args.slice(2),
    "--check",
    "extra",
  ]);
  assert.equal(hidden.client.scenario.worldPreset, "normal");
  assert.equal(hidden.client.scenario.seed, "-5678901234567890123");
  assert.equal(hidden.client.scenario.generateStructures, false);
  const nextDir = path.join(runs, nextId);
  fs.mkdirSync(nextDir);
  fs.writeFileSync(path.join(nextDir, "plan.json"), JSON.stringify(hidden));
  fs.writeFileSync(
    path.join(nextDir, "verdict.json"),
    JSON.stringify({ status: "FAIL" }),
  );
  await assert.rejects(evidence.verifiedRun(root, sha256), /TEST_FAILED/);
  assert.throws(
    () => evidence.requireHistory(root, request),
    /Missing checks for this JAR: extra/,
  );
  assert.doesNotThrow(() =>
    evidence.requireHistory(root, { ...hidden, runId: "another" }),
  );
  await assert.rejects(
    runTest(cwd, path.basename(root), args, AbortSignal.abort()),
    /abort/i,
  );
  for (const bad of [
    [],
    ["--both", "--client", "--check", "a"],
    ["--client"],
    ["--both"],
  ])
    await assert.rejects(evidence.testPlan(root, id, bad));

  fs.mkdirSync(path.join(parent, "20261215T171532775Z-3a0a10fe"));
  await assert.rejects(verifiedRun(root, sha256), /UNVERIFIED/);
});
