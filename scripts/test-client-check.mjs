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
  "pi_lamp:waystation_lamp",
  "--recipe",
  "pi_lamp:waystation_lamp",
  "--metal",
  "minecraft:copper_ingot",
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
test("coordinate triggers and mandatory lamp recipe", () => {
  for (const trigger of ["minecraft:paper", "minecraft:feather"])
    assert.equal(
      scenario(["--scenario", "station-coordinates", "--trigger", trigger])
        .trigger,
      trigger,
    );
  assert.throws(() => scenario([...args.slice(0, 6), "--light", "15"]));
  assert.throws(() =>
    scenario([
      "--scenario",
      "station-coordinates",
      "--trigger",
      "minecraft:stick",
    ]),
  );
});
test("reject a different block or recipe in the same lamp project", () => {
  for (const flag of ["--block", "--recipe"]) {
    const alternate = [...args, "15"];
    alternate[alternate.indexOf(flag) + 1] = "pi_lamp:other_lamp";
    assert.throws(() => scenario(alternate), /UNVERIFIED_SCENARIO/);
  }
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
import { zip } from "./fixture-zip.mjs";
import { toolchain, toolchainSha256 } from "../.pi/lib/mod-build.ts";
import {
  digest,
  evaluate,
  delivery,
} from "../.pi/lib/client-check-evidence.ts";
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
  const jar = "pi_lamp-2.jar";
  const manifest = fs
    .readFileSync(
      new URL(
        "../reference/pi-lamp/src/main/resources/META-INF/neoforge.mods.toml",
        import.meta.url,
      ),
      "utf8",
    )
    .replace("1.0.0", "2");
  const build = (features, resources = {}) => {
    const data = zip({
      "META-INF/neoforge.mods.toml": manifest,
      ...resources,
      "Main.class": features,
    });
    const sha256 = digest(data);
    const record = {
      jar: "build/libs/" + jar,
      jarSha256: sha256,
      modId: "pi_lamp",
      version: "2",
      inputSha256: "a".repeat(64),
      toolchain,
      toolchainSha256,
    };
    fs.mkdirSync(path.join(root, "build/libs"), { recursive: true });
    fs.writeFileSync(path.join(root, record.jar), data);
    fs.writeFileSync(
      path.join(root, "build/record.json"),
      JSON.stringify(record),
    );
    return { data, sha256 };
  };
  const title = "net/minecraft/client/gui/screens/TitleScreen";
  const broken = build("waystation_lamp");
  assert.throws(() => delivery(root, broken.sha256), /Missing archive entry/);
  const dir = new URL(
    "../reference/pi-lamp/src/main/resources/assets/",
    import.meta.url,
  );
  const resources = Object.fromEntries(
    fs
      .readdirSync(dir, { recursive: true })
      .map((name) => name.replaceAll("\\", "/"))
      .filter((name) => fs.statSync(new URL(name, dir)).isFile())
      .map((name) => ["assets/" + name, fs.readFileSync(new URL(name, dir))]),
  );
  const combined = build(
    title +
      " waystation_lamp net/neoforged/neoforge/event/entity/player/PlayerInteractEvent$RightClickBlock",
    resources,
  );
  assert.deepEqual(delivery(root, combined.sha256).required, [
    "title-clock",
    "station-coordinates",
    "waystation-lamp",
  ]);
  await assert.rejects(
    verifiedRun(root, combined.sha256),
    /MISSING_CLIENT_CHECK/,
  );
  const recipe = JSON.parse(
    fs.readFileSync(
      new URL(
        "../reference/pi-lamp/src/main/resources/data/pi_lamp/recipe/waystation_lamp.json",
        import.meta.url,
      ),
    ),
  );
  const lamp = build("waystation_lamp", {
    ...resources,
    "data/pi_lamp/recipe/waystation_lamp.json": JSON.stringify(recipe),
  });
  const legacy = {
    scenario: "waystation-lamp",
    runId,
    sha256: lamp.sha256,
    control: "normal",
    exit: 0,
  };
  save("mods/" + jar, lamp.data);
  save("verdict.json", JSON.stringify({ ...legacy, status: "PASS", shots: 6 }));
  save("process.json", JSON.stringify(legacy));
  save("scenario.json", JSON.stringify({ ...legacy, id: legacy.scenario }));
  await assert.rejects(verifiedRun(root, lamp.sha256), /PROOF_CHANGED/);
  const current = { ...legacy, proof: delivery(root, lamp.sha256) };
  save("process.json", JSON.stringify(current));
  const wrongRecipe = [
    "--scenario",
    "waystation-lamp",
    "--block",
    "pi_lamp:waystation_lamp",
    "--recipe",
    "pi_lamp:waystation_lamp",
    "--metal",
    "minecraft:iron_ingot",
    "--light",
    "15",
  ];
  save(
    "scenario.json",
    JSON.stringify({
      ...current,
      ...scenario(wrongRecipe),
      jar,
      mod: "pi_lamp",
      version: "2",
      minecraft: toolchain.minecraft,
      neoforge: toolchain.neoforge,
      args: wrongRecipe,
    }),
  );
  await assert.rejects(verifiedRun(root, lamp.sha256), /RECIPE_CHANGED/);
  const { data, sha256 } = build(title);
  const proof = delivery(root, sha256);
  save("mods/" + jar, data);
  const args = ["--scenario", "title-clock", "--label", "Demo"];
  const plan = scenario(args);
  const context = {
    proof,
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
    mod: "pi_lamp",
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
  assert.deepEqual(await verifiedRun(root, sha256), {
    runId,
    clientChecks: { "title-clock": runId },
    proof,
  });
  await assert.rejects(verifiedRun(root, "0".repeat(64)));
  for (const change of [
    { side: "server" },
    { dependenciesSha256: "wrong" },
    { buildSha256: "wrong" },
    { required: [] },
  ]) {
    save(
      "process.json",
      JSON.stringify({ ...context, proof: { ...proof, ...change } }),
    );
    await assert.rejects(verifiedRun(root, sha256), /PROOF_CHANGED/);
  }
  save("process.json", JSON.stringify(context));
  save("mods/extra.jar", "unexpected");
  await assert.rejects(verifiedRun(root, sha256), /UNEXPECTED_MODS/);
  fs.unlinkSync(path.join(folder, "mods/extra.jar"));
  save("mods/" + jar, "changed");
  await assert.rejects(verifiedRun(root, sha256), /JAR_CHANGED/);
  save("mods/" + jar, data);
  save("report.json", JSON.stringify({ ...report, note: "changed" }));
  await assert.rejects(verifiedRun(root, sha256), /EVIDENCE_CHANGED/);
  save("report.json", JSON.stringify(report));
  const multi = build(title + " waystation_lamp", resources);
  const multiple = {
    sha256: multi.sha256,
    proof: delivery(root, multi.sha256),
  };
  save("mods/" + jar, multi.data);
  save("scenario.json", JSON.stringify({ ...input, ...multiple }));
  save("process.json", JSON.stringify({ ...context, ...multiple }));
  observations[0].sha256 = multi.sha256;
  save("report.json", JSON.stringify(report));
  save("verdict.json", JSON.stringify(evaluate(folder, multi.sha256)));
  await assert.rejects(
    verifiedRun(root, multi.sha256),
    /MISSING_CLIENT_CHECK: waystation-lamp/,
  );
  save("evidence/" + observations[1].png, "bad");
  await assert.rejects(verifiedRun(root, multi.sha256), /BAD_PNG/);
});
