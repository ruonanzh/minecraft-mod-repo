import fs from "node:fs";
import { inspectArtifact } from "./mod-artifacts.ts";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import { readRuntimeTargets } from "./runtime-pins.ts";
import { runIds } from "./test-runs.ts";
export { runIds };
import { verify as behavior } from "../../tools/client-check/behavior/verify.mjs";
import { verify as world } from "../../tools/client-check/world-check/verify.mjs";
import { verify as menu } from "../../tools/client-check/acceptance/verify.mjs";

export function scenario(args: string[]) {
  // parseArgs treats a separate negative seed as another option.
  const parsed = args.slice();
  const index = parsed.indexOf("--seed");
  if (index >= 0 && /^-\d/.test(parsed[index + 1]))
    parsed.splice(index, 2, "--seed=" + parsed[index + 1]);
  const { values: v, tokens } = parseArgs({
    args: parsed,
    tokens: true,
    options: {
      scenario: { type: "string" },
      check: { type: "string", multiple: true },
      label: { type: "string" },
      block: { type: "string" },
      recipe: { type: "string" },
      light: { type: "string" },
      world: { type: "string" },
      seed: { type: "string" },
      "no-structures": { type: "boolean" },
    },
  });
  const worldArgs =
    Number(v.world !== undefined) +
    Number(v.seed !== undefined) +
    Number(!!v["no-structures"]);
  const worldPreset = v.world ?? "flat";
  if (
    (worldArgs && v.scenario !== "behavior") ||
    (worldPreset !== "flat" && worldPreset !== "normal")
  )
    throw Error(
      "INVALID_WORLD: Use --world flat or --world normal with Behavior.java.",
    );
  if (
    v.scenario === "behavior" &&
    v.check?.length &&
    tokens.length === 1 + v.check.length + worldArgs &&
    new Set(v.check).size === v.check.length &&
    v.check.every((name) => /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(name))
  ) {
    const rawSeed = v.seed ?? "314159";
    const seed = /^[+-]?\d+$/.test(rawSeed) ? BigInt(rawSeed) : null;
    if (seed === null || BigInt.asIntN(64, seed) !== seed)
      throw Error("INVALID_SEED: Use a signed 64-bit integer for --seed.");
    return {
      id: v.scenario,
      checks: v.check,
      worldPreset,
      seed: String(seed),
      generateStructures: worldPreset === "normal" && !v["no-structures"],
    };
  }
  assert(!v.check, "INVALID_ARGUMENTS");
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
  const id = /^[a-z0-9_.-]+:[a-z0-9_.\/-]+$/;
  if (
    v.scenario === "waystation-lamp" &&
    args.length === 8 &&
    id.test(v.block || "") &&
    id.test(v.recipe || "") &&
    ["10", "15"].includes(v.light || "")
  )
    return {
      id: v.scenario,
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
  assert.equal(input.sha256, sha256, "JAR_CHANGED");
  const runDir =
    path.basename(folder) === "client" ? path.dirname(folder) : folder;
  if (folder !== runDir) {
    assert.notEqual(input.jar, "pi-check-helper.jar", "HELPER_NAME_CONFLICT");
    assert.equal(
      digest(fs.readFileSync(safePath(folder, "mods", "pi-check-helper.jar"))),
      context.helperSha256,
      "HELPER_CHANGED",
    );
  }
  assert.equal(input.runId, path.basename(runDir));
  assert.equal(input.id, context.scenario);
  const { minecraft, neoforge } = readRuntimeTargets();
  assert.equal(input.minecraft, minecraft);
  assert.equal(input.neoforge, neoforge);
  assert.equal(input.control, "normal");
  const parsed = scenario(input.args);
  for (const [key, value] of Object.entries(parsed))
    assert.deepEqual(input[key], value);
  assert.equal(
    digest(fs.readFileSync(safePath(folder, "mods", input.jar))),
    sha256,
    "JAR_CHANGED",
  );
  if (input.id === "behavior") {
    const artifact = inspectArtifact(path.resolve(runDir, "../../.."));
    assert.equal(artifact.jarSha256, sha256, "JAR_CHANGED");
    assert.equal(path.basename(artifact.jar), input.jar, "JAR_CHANGED");
    for (const [key, value] of Object.entries(artifact.binding))
      assert.equal(input[key], value, "EVIDENCE_CHANGED");
    assert.equal(
      context.scenarioSha256,
      digest(Buffer.from(JSON.stringify(input))),
      "EVIDENCE_CHANGED",
    );
    const current = safePath(
      path.dirname(path.dirname(runDir)),
      "Behavior.java",
    );
    for (const file of [current, safePath(folder, "Behavior.java")])
      assert.equal(
        digest(fs.readFileSync(file)),
        input.behaviorSha256,
        "EVIDENCE_CHANGED",
      );
  }
  const verify =
    input.id === "behavior"
      ? behavior
      : input.id === "waystation-lamp"
        ? world
        : menu;
  return {
    ...verify(folder, input, context, read),
    ...(input.id === "behavior"
      ? {
          side: input.side,
          mod: input.mod,
          version: input.version,
          dependenciesSha256: input.dependenciesSha256,
          toolchainSha256: input.toolchainSha256,
          inputSha256: input.inputSha256,
        }
      : {}),
    reportSha256: digest(fs.readFileSync(safePath(folder, "report.json"))),
  };
}

export function requirePreviousChecks(
  modDir: string,
  jarSha256: string,
  plan: ReturnType<typeof scenario>,
  currentId?: string,
) {
  const root = safePath(modDir, ".preview", "client-check");
  if (!fs.existsSync(root)) return;
  const supplied = new Set(plan.id === "behavior" ? plan.checks : []);
  const missing = new Set<string>();
  for (const id of runIds(root)) {
    if (id === currentId) continue;
    const file = safePath(root, id, "scenario.json");
    if (!fs.existsSync(file)) continue;
    const prior = JSON.parse(fs.readFileSync(file, "utf8"));
    if (prior.sha256 !== jarSha256 || prior.id !== "behavior") continue;
    for (const name of prior.checks) if (!supplied.has(name)) missing.add(name);
  }
  if (missing.size)
    throw Error(
      "UNVERIFIED: Missing checks for this JAR: " +
        [...missing].sort().join(", ") +
        ". Restore the original IDs in Behavior.java and --check arguments, then retry.",
    );
}

export async function verifiedRun(
  modDir: string,
  jarSha256: string,
): Promise<string> {
  const root = fs.realpathSync(safePath(modDir, ".preview", "client-check"));
  const runs = runIds(root);
  const id = runs[0];
  if (id) {
    const verdictPath = safePath(root, id, "verdict.json");
    assert(fs.existsSync(verdictPath), "UNVERIFIED");
    const verdict = JSON.parse(fs.readFileSync(verdictPath, "utf8"));
    assert.equal(verdict.sha256, jarSha256, "NO_MATCHING_CLIENT_CHECK");
    const input = JSON.parse(
      fs.readFileSync(safePath(root, id, "scenario.json"), "utf8"),
    );
    if (fs.existsSync(safePath(modDir, ".preview", "Behavior.java")))
      assert.equal(input.id, "behavior", "UNVERIFIED");
    assert.equal(verdict.status, "PASS", "UNVERIFIED");
    requirePreviousChecks(modDir, jarSha256, input, id);
    assert.deepEqual(
      evaluate(path.join(root, id), jarSha256),
      verdict,
      "EVIDENCE_CHANGED",
    );
    return id;
  }
  throw Error("NO_MATCHING_CLIENT_CHECK");
}
