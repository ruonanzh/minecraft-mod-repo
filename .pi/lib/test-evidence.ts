import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { inspectArtifact, hash } from "./mod-artifacts.ts";
import {
  evaluate,
  runIds,
  safePath,
  scenario,
  requirePreviousChecks,
} from "./client-check-evidence.ts";

function toolsDigest() {
  const files = [
    "tools/mod-dev/test.ts",
    ".pi/lib/test-evidence.ts",
    ".pi/lib/client-check-evidence.ts",
    ".pi/lib/modlens.ts",
    ".pi/lib/build-runtime.ts",
    ".pi/lib/runtime-play.ts",
    ".pi/lib/runtime-compatibility.ts",
  ];
  const base = path.resolve(import.meta.dirname, "../../tools/client-check");
  for (const name of fs.readdirSync(base, {
    recursive: true,
    encoding: "utf8",
  })) {
    if (
      !/\.(ts|mjs|java|gradle|toml|properties|nbt|json)$/.test(name) ||
      /(^|[\\/])(build|\.gradle|run)([\\/])|\.test\.mjs$/.test(name)
    )
      continue;
    files.push("tools/client-check/" + name.replaceAll("\\", "/"));
  }
  return hash(
    JSON.stringify(
      files
        .sort()
        .map((file) => [
          file,
          hash(
            fs.readFileSync(path.resolve(import.meta.dirname, "../..", file)),
          ),
        ]),
    ),
  );
}

export async function testPlan(root: string, runId: string, args: string[]) {
  const artifact = inspectArtifact(root);
  assert(
    !args.includes("--both"),
    "Migrate ServerChecks.java to Behavior.java and use --check ID for each observation.",
  );
  const params = args.filter((a) => a !== "--offline" && a !== "--client");
  assert(
    args.length - params.length ===
      Number(args.includes("--offline")) + Number(args.includes("--client")),
    "INVALID_ARGUMENTS",
  );
  const clientArgs = params.includes("--scenario")
    ? params
    : ["--scenario", "behavior", ...params];
  if (clientArgs[1] === "behavior" && !clientArgs.includes("--check"))
    throw Error(
      "MISSING_CHECK: Supply --check ID for each observation in Behavior.java.",
    );
  const requested = scenario(clientArgs);
  let sourceSha256 = null;
  if (requested.id === "behavior") {
    const file = safePath(root, ".preview", "Behavior.java");
    assert(
      fs.existsSync(file),
      "MISSING_TEST_SOURCE: .preview/Behavior.java. Migrate any ServerChecks.java observations.",
    );
    sourceSha256 = hash(fs.readFileSync(file));
  }
  const { side, ...build } = artifact.binding;
  return {
    protocol: "play-client-v1",
    runId,
    args,
    sha256: artifact.jarSha256,
    jar: path.basename(artifact.jar),
    build,
    supportedSide: side,
    toolsSha256: toolsDigest(),
    client: { args: clientArgs, scenario: requested, sourceSha256 },
  };
}
type Plan = Awaited<ReturnType<typeof testPlan>>;
type History = {
  client?: Plan["client"] | null;
  server?: { checks?: string[]; assertions?: string[] } | null;
};
function json(folder: string, ...parts: string[]) {
  return JSON.parse(fs.readFileSync(safePath(folder, ...parts), "utf8"));
}
function requirements(plan: History) {
  const c = plan.client?.scenario;
  const ids = new Set(
    c?.id === "behavior" ? c.checks : c ? [JSON.stringify(c)] : [],
  );
  const server = plan.server;
  if (!server) return ids;
  const observations = server.assertions?.length
    ? server.assertions
    : (server.checks ?? []);
  const names = observations.map((key) => key.split("/").at(-1)!);
  // Preserve independently named assertions even when two cases used the same short ID.
  const existing = new Set(ids);
  for (const [i, key] of observations.entries()) {
    const name = names[i];
    ids.add(
      existing.has(name) || names.indexOf(name) !== names.lastIndexOf(name)
        ? "server." + key.replaceAll("/", ".")
        : name,
    );
  }
  return ids;
}
export function requireHistory(root: string, plan: Plan) {
  requirePreviousChecks(root, plan.sha256, plan.client.scenario);
  const parent = safePath(root, ".preview", "test-runs");
  if (!fs.existsSync(parent)) return;
  const supplied = requirements(plan);
  const missing = new Set<string>();
  for (const id of runIds(parent)) {
    if (id === plan.runId || !fs.existsSync(safePath(parent, id, "plan.json")))
      continue;
    const prior = json(parent, id, "plan.json");
    if (prior.sha256 !== plan.sha256) continue;
    for (const key of requirements(prior))
      if (!supplied.has(key)) missing.add(key);
  }
  assert(
    !missing.size,
    "UNVERIFIED: Missing checks for this JAR: " +
      [...missing].join(", ") +
      ". Preserve these observations in Behavior.java and --check arguments.",
  );
}
export async function summarize(root: string, plan: Plan) {
  const folder = safePath(root, ".preview", "test-runs", plan.runId);
  assert.deepEqual(json(folder, "plan.json"), plan, "EVIDENCE_CHANGED");
  assert.equal(
    plan.protocol,
    "play-client-v1",
    "STALE_TEST_PLAN: Run the isolated client test for this JAR.",
  );
  assert.deepEqual(
    await testPlan(root, plan.runId, plan.args),
    plan,
    "STALE_TEST_PLAN",
  );
  requireHistory(root, plan);
  const dir = safePath(folder, "client");
  const input = json(dir, "scenario.json");
  assert.deepEqual(input.args, plan.client.args, "CLIENT_PLAN_CHANGED");
  assert.equal(input.hidden, true, "INPUT_MODE_CHANGED");
  assert.equal(input.mod, plan.build.mod);
  assert.equal(input.version, plan.build.version);
  assert.equal(input.jar, plan.jar);
  const client = evaluate(dir, plan.sha256);
  assert.equal(client.status, "PASS", "CLIENT_CHECK_FAILED");
  assert.deepEqual(json(dir, "verdict.json"), client, "EVIDENCE_CHANGED");
  return {
    runId: plan.runId,
    sha256: plan.sha256,
    planSha256: hash(JSON.stringify(plan)),
    status: "PASS",
    client,
  };
}
export async function verifiedRun(root: string, sha256: string) {
  const parent = safePath(root, ".preview", "test-runs");
  const id = fs.existsSync(parent) ? runIds(parent)[0] : undefined;
  assert(id, "NO_MATCHING_TEST: Run the isolated client test for this JAR.");
  const folder = safePath(parent, id);
  assert(fs.existsSync(safePath(folder, "verdict.json")), "TEST_INCOMPLETE");
  const verdict = json(folder, "verdict.json");
  assert.equal(
    verdict.status,
    "PASS",
    "TEST_FAILED: " + String(verdict.reason ?? "UNVERIFIED"),
  );
  const plan = json(folder, "plan.json");
  assert.equal(plan.sha256, sha256, "JAR_CHANGED");
  assert.equal(plan.runId, id, "STALE_TEST_PLAN");
  assert.deepEqual(await summarize(root, plan), verdict, "EVIDENCE_CHANGED");
  return id;
}
