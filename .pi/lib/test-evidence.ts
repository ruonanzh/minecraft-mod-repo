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
  verifiedRun as legacyRun,
} from "./client-check-evidence.ts";

function toolsDigest(server: boolean, client: boolean) {
  const files = [
    "tools/mod-dev/test.ts",
    ".pi/lib/test-evidence.ts",
    ".pi/lib/client-check-evidence.ts",
  ];
  if (client && fs.existsSync(path.resolve(import.meta.dirname, "modlens.ts")))
    files.push(".pi/lib/modlens.ts");
  for (const dir of [
    ...(server ? ["game-test"] : []),
    ...(client ? ["client-check"] : []),
  ]) {
    const base = path.resolve(import.meta.dirname, "../../tools", dir);
    for (const name of fs.readdirSync(base, {
      recursive: true,
      encoding: "utf8",
    })) {
      if (
        !/\.(ts|mjs|java|gradle|toml|properties|nbt|json)$/.test(name) ||
        /(^|[\\/])(build|\.gradle|run)([\\/])|\.test\.mjs$/.test(name)
      )
        continue;
      files.push("tools/" + dir + "/" + name.replaceAll("\\", "/"));
    }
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
  const params = args.filter((a) => a !== "--offline");
  const legacy = params.includes("--scenario");
  const server = !legacy && !params.includes("--client");
  const client =
    legacy || params.includes("--client") || params.includes("--both");
  const clientArgs = legacy
    ? params
    : [
        "--scenario",
        "behavior",
        ...params.filter((a) => a !== "--client" && a !== "--both"),
      ];
  assert(
    legacy ||
      (client ? params.length === clientArgs.length - 1 : params.length === 0),
    "INVALID_ARGUMENTS",
  );
  const requested = client ? scenario(clientArgs) : undefined;
  const read = (name: string) => {
    const file = safePath(root, ".preview", name);
    assert(fs.existsSync(file), "MISSING_TEST_SOURCE: .preview/" + name);
    return fs.readFileSync(file);
  };
  const source = server ? read("ServerChecks.java") : undefined;
  const runner = source ? await import("../../tools/game-test/run.ts") : null;
  const checks = runner && source ? runner.serverChecks(source.toString()) : [];
  const assertions =
    runner && source ? runner.serverAssertions(source.toString()) : [];
  if (server)
    assert(
      checks.length && checks.length === new Set(checks).size,
      "INVALID_SERVER_CHECKS",
    );
  const { side, ...build } = artifact.binding;
  return {
    runId,
    args,
    sha256: artifact.jarSha256,
    jar: path.basename(artifact.jar),
    build,
    supportedSide: side,
    toolsSha256: toolsDigest(server, client),
    server: source ? { checks, assertions, sourceSha256: hash(source) } : null,
    client: requested
      ? {
          args: clientArgs,
          scenario: requested,
          sourceSha256:
            requested.id === "behavior" ? hash(read("Behavior.java")) : null,
        }
      : null,
  };
}
type Plan = Awaited<ReturnType<typeof testPlan>>;
function json(folder: string, ...parts: string[]) {
  return JSON.parse(fs.readFileSync(safePath(folder, ...parts), "utf8"));
}
function requirements(plan: Plan) {
  const c = plan.client?.scenario;
  return [
    ...(plan.server?.checks ?? []).map((id) => "server/" + id),
    ...(plan.server?.assertions ?? []).map((id) => "assertion/" + id),
    ...(c && !plan.args.includes("--scenario") ? ["hidden/client"] : []),
    ...(c?.id === "behavior"
      ? (c.checks ?? []).map((id) => "client/" + id)
      : c
        ? ["client/" + JSON.stringify(c)]
        : []),
  ];
}
export function requireHistory(root: string, plan: Plan) {
  requirePreviousChecks(
    root,
    plan.sha256,
    plan.client?.scenario ?? { id: "behavior", checks: [] },
  );
  const parent = safePath(root, ".preview", "test-runs");
  if (!fs.existsSync(parent)) return;
  const supplied = new Set(requirements(plan));
  const missing = new Set<string>();
  for (const id of runIds(parent)) {
    if (id === plan.runId) continue;
    if (!fs.existsSync(safePath(parent, id, "plan.json"))) continue;
    const prior = json(parent, id, "plan.json") as Plan;
    if (prior.sha256 !== plan.sha256) continue;
    for (const key of requirements(prior))
      if (!supplied.has(key)) missing.add(key);
  }
  assert(
    !missing.size,
    "UNVERIFIED: Missing checks for this JAR: " + [...missing].join(", "),
  );
}
export async function summarize(root: string, plan: Plan) {
  const folder = safePath(root, ".preview", "test-runs", plan.runId);
  assert.deepEqual(json(folder, "plan.json"), plan, "EVIDENCE_CHANGED");
  assert.deepEqual(
    await testPlan(root, plan.runId, plan.args),
    plan,
    "STALE_TEST_PLAN",
  );
  requireHistory(root, plan);
  const server = plan.server
    ? (await import("../../tools/game-test/run.ts")).verifyServerCheck({
        root,
        folder: safePath(folder, "server"),
        runId: plan.runId,
        artifact: inspectArtifact(root),
        checks: plan.server.checks,
      })
    : null;
  if (plan.server) assert.equal(server?.status, "PASS", "SERVER_CHECK_FAILED");
  let client = null;
  if (plan.client) {
    const dir = safePath(folder, "client");
    const input = json(dir, "scenario.json");
    assert.deepEqual(input.args, plan.client.args, "CLIENT_PLAN_CHANGED");
    assert.equal(
      input.hidden,
      !plan.args.includes("--scenario") ? true : undefined,
      "INPUT_MODE_CHANGED",
    );
    assert.equal(input.mod, plan.build.mod);
    assert.equal(input.version, plan.build.version);
    assert.equal(input.jar, plan.jar);
    client = evaluate(dir, plan.sha256);
    assert.equal(client.status, "PASS", "CLIENT_CHECK_FAILED");
    assert.deepEqual(json(dir, "verdict.json"), client, "EVIDENCE_CHANGED");
  }
  return {
    runId: plan.runId,
    sha256: plan.sha256,
    planSha256: hash(JSON.stringify(plan)),
    status: "PASS",
    server,
    client,
  };
}
export async function verifiedRun(root: string, sha256: string) {
  const parent = safePath(root, ".preview", "test-runs");
  const id = fs.existsSync(parent) ? runIds(parent)[0] : undefined;
  if (!id) {
    assert(
      !fs.existsSync(safePath(root, ".preview", "ServerChecks.java")) &&
        fs.existsSync(safePath(root, ".preview", "client-check")),
      "NO_MATCHING_TEST",
    );
    return legacyRun(root, sha256);
  }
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
