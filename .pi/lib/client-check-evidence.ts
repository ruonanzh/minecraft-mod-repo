import { checkLampAssets } from "./lamp-assets.ts";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import { verify as world } from "../../tools/client-check/world-check/verify.mjs";
import { verify as menu } from "../../tools/client-check/acceptance/verify.mjs";

import { parse } from "../../vendor/smol-toml/index.cjs";
import { openZip } from "./zip.ts";
import { readBuildRecord, toolchain, toolchainSha256 } from "./mod-build.ts";
import { checkDependencies } from "./mod-deps.ts";
import { manifest, readFile } from "./mod-artifacts.ts";
import { verify as coordinates } from "../../tools/client-check/coordinate-check/verify.mjs";

export function scenario(args: string[]) {
  const { values: v } = parseArgs({
    args,
    options: {
      trigger: { type: "string" },
      metal: { type: "string" },
      scenario: { type: "string" },
      label: { type: "string" },
      block: { type: "string" },
      recipe: { type: "string" },
      light: { type: "string" },
    },
  });
  assert.equal(args.length, Object.keys(v).length * 2, "INVALID_ARGUMENTS");
  if (
    v.scenario === "title-clock" &&
    v.label?.trim() &&
    !/[\r\n]/.test(v.label) &&
    args.length === 4
  )
    return {
      id: v.scenario,
      label: v.label,
      steps: [
        "loaded",
        "label",
        "click-label",
        "clock",
        "advance",
        "open-mods",
        "mods",
        "back",
        "still-on",
        "click-clock",
        "label",
        "click-label",
        "clock",
        "advance",
        "click-clock",
        "label",
      ],
    };
  if (
    v.scenario === "station-coordinates" &&
    args.length === 4 &&
    ["minecraft:paper", "minecraft:feather"].includes(v.trigger || "")
  )
    return { id: v.scenario, trigger: v.trigger };
  const lamp = "pi_lamp:waystation_lamp";
  if (
    v.scenario === "waystation-lamp" &&
    args.length === 10 &&
    ["minecraft:copper_ingot", "minecraft:iron_ingot"].includes(
      v.metal || "",
    ) &&
    v.block === lamp &&
    v.recipe === lamp &&
    ["10", "15"].includes(v.light || "")
  )
    return {
      id: v.scenario,
      metal: v.metal,
      block: v.block,
      recipe: v.recipe,
      light: Number(v.light),
    };
  throw Error("UNVERIFIED_SCENARIO");
}

export function safePath(root: string, ...parts: string[]) {
  let current = path.resolve(root);
  assert(!fs.lstatSync(current).isSymbolicLink(), "UNSAFE_ROOT");
  for (const name of parts) {
    assert(
      /^[\w.-]+$/.test(name) && name !== "." && name !== "..",
      "UNSAFE_NAME",
    );
    current = path.join(current, name);
    assert(
      !fs.lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink(),
      "UNSAFE_PATH",
    );
  }
  return current;
}
export const digest = (b: Buffer) =>
  createHash("sha256").update(b).digest("hex");
// The three supported examples have distinct compiled API references and resources.
// A test command may select one probe, but cannot narrow the installation checks.
export function delivery(root: string, sha256: string) {
  const record = readBuildRecord(root);
  assert.equal(record.jarSha256, sha256, "JAR_CHANGED");
  assert.equal(record.toolchainSha256, toolchainSha256, "TOOLCHAIN_CHANGED");
  assert.deepEqual(record.toolchain, toolchain, "TOOLCHAIN_CHANGED");
  const jar = path.basename(record.jar);
  assert.equal(record.jar, "build/libs/" + jar);
  const data = readFile(safePath(root, "build", "libs", jar));
  assert.equal(digest(data), sha256, "JAR_CHANGED");
  const zip = openZip(data);
  const meta = parse(zip.read(manifest).toString()) as Record<string, unknown>;
  checkDependencies(meta, record.modId);
  const dependencies = (meta.dependencies as Record<string, unknown>)[
    record.modId
  ];
  let title = false,
    coordinates = false;
  let lamp = zip.names.some((name) => name.endsWith("/waystation_lamp.json"));
  for (const name of zip.names) {
    if (!name.endsWith(".class")) continue;
    const bytes = zip.read(name);
    title ||= bytes.includes("net/minecraft/client/gui/screens/TitleScreen");
    coordinates ||= bytes.includes(
      "net/neoforged/neoforge/event/entity/player/PlayerInteractEvent$RightClickBlock",
    );
    lamp ||= bytes.includes("waystation_lamp");
  }
  const required: string[] = [];
  if (title) required.push("title-clock");
  if (coordinates) required.push("station-coordinates");
  if (lamp) {
    assert.equal(record.modId, "pi_lamp", "UNVERIFIED_LAMP_PROJECT");
    checkLampAssets(zip, record.modId);
    required.push("waystation-lamp");
  }
  assert(required.length, "UNVERIFIED_SCENARIO");
  const { minecraft, neoforge } = toolchain;
  return {
    required,
    side: "client",
    minecraft,
    neoforge,
    jar,
    sha256,
    mod: record.modId,
    version: record.version,
    buildSha256: digest(Buffer.from(JSON.stringify(record))),
    dependenciesSha256: digest(
      Buffer.from(JSON.stringify({ minecraft, neoforge, dependencies })),
    ),
  };
}

export function evaluate(folder: string, sha256: string) {
  const read = (file: string, enc?: BufferEncoding) => {
    const relative = path.relative(folder, file);
    const data = fs.readFileSync(safePath(folder, ...relative.split(path.sep)));
    return enc ? data.toString(enc) : data;
  };
  const json = (file: string) =>
    JSON.parse(String(read(path.join(folder, file + ".json"))));
  const input = json("scenario"),
    context = json("process");
  const proof = delivery(path.resolve(folder, "../../.."), sha256);
  assert.deepEqual(input.proof, proof, "PROOF_CHANGED");
  assert.deepEqual(context.proof, proof, "PROOF_CHANGED");
  assert(proof.required.includes(input.id), "WRONG_SCENARIO");
  for (const key of [
    "jar",
    "mod",
    "version",
    "sha256",
    "minecraft",
    "neoforge",
  ] as const)
    assert.equal(input[key], proof[key], "ARTIFACT_CHANGED");
  assert.equal(input.id, context.scenario);
  assert.equal(input.control, "normal");
  const parsed = scenario(input.args);
  for (const [key, value] of Object.entries(parsed))
    assert.deepEqual(input[key], value);
  assert.deepEqual(
    fs
      .readdirSync(safePath(folder, "mods"))
      .filter((name) => /\.jar$/i.test(name)),
    [input.jar],
    "UNEXPECTED_MODS",
  );
  assert.equal(
    digest(fs.readFileSync(safePath(folder, "mods", input.jar))),
    sha256,
    "JAR_CHANGED",
  );
  if (input.id === "waystation-lamp") {
    const zip = openZip(readFile(safePath(folder, "mods", input.jar)));
    const [namespace, name] = input.recipe.split(":");
    const recipe = JSON.parse(
      zip.read("data/" + namespace + "/recipe/" + name + ".json").toString(),
    );
    assert.equal(recipe.type, "minecraft:crafting_shaped");
    assert.deepEqual(recipe.pattern, [" C ", "GTG", " R "]);
    assert.deepEqual(
      recipe.key,
      {
        C: { item: input.metal },
        G: { item: "minecraft:glass" },
        T: { item: "minecraft:torch" },
        R: { item: "minecraft:redstone" },
      },
      "RECIPE_CHANGED",
    );
    assert.deepEqual(recipe.result, { id: input.block, count: 1 });
  }
  const verify =
    input.id === "waystation-lamp"
      ? world
      : input.id === "station-coordinates"
        ? coordinates
        : menu;
  return {
    ...verify(folder, input, context, read),
    scenarioSha256: digest(read(path.join(folder, "scenario.json")) as Buffer),
    logSha256: digest(read(path.join(folder, "logs", "latest.log")) as Buffer),
    reportSha256: digest(fs.readFileSync(safePath(folder, "report.json"))),
  };
}

export async function verifiedRun(modDir: string, jarSha256: string) {
  const preview = safePath(modDir, ".preview", "client-check");
  const proof = delivery(modDir, jarSha256);
  const missing = new Set(proof.required);
  const clientChecks: Record<string, string> = {};
  const root = fs.existsSync(preview) ? fs.realpathSync(preview) : preview;
  const runs = (fs.existsSync(root) ? fs.readdirSync(root) : [])
    .filter((s) => /^\d{8}T\d{9}Z-[a-f0-9]{8}$/.test(s))
    .sort()
    .reverse();
  for (const id of runs) {
    const verdictPath = safePath(root, id, "verdict.json");
    if (!fs.existsSync(verdictPath)) continue;
    const verdict = JSON.parse(fs.readFileSync(verdictPath, "utf8"));
    if (verdict.sha256 !== jarSha256) continue;
    if (!missing.has(verdict.scenario)) continue;
    assert.equal(verdict.status, "PASS", "UNVERIFIED");
    assert.deepEqual(
      evaluate(path.join(root, id), jarSha256),
      verdict,
      "EVIDENCE_CHANGED",
    );
    missing.delete(verdict.scenario);
    clientChecks[verdict.scenario] = id;
    if (!missing.size)
      return { runId: Object.values(clientChecks)[0], clientChecks, proof };
  }
  throw Error("MISSING_CLIENT_CHECK: " + [...missing].join(", "));
}
