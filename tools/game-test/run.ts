import { gameTestMissing } from "./runtime.ts";
import fs from "node:fs";
import { join, basename } from "node:path";
import assert from "node:assert/strict";
import {
  hash,
  readFile,
  type inspectArtifact,
} from "../../.pi/lib/mod-artifacts.ts";
import { runGradle, firstDiagnostic } from "../../.pi/lib/mod-build.ts";
import type { developmentPaths } from "../../.pi/lib/runtime-java.ts";

type Options = {
  root: string;
  folder: string;
  runId: string;
  artifact: ReturnType<typeof inspectArtifact>;
  checks: string[];
};
const template = join(import.meta.dirname, "project");
function declarations(source: string) {
  const code = source.replace(
    /"""[\s\S]*?"""|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g,
    (s) => (/^"[A-Za-z0-9_.-]+"$/.test(s) ? s : " "),
  );
  const ids = Array.from(
    code.matchAll(/\bpublic\s+static\s+void\s+(\w+)\s*\(\s*Probe\s+\w+\s*\)/g),
    (m) => m[1],
  );
  if (
    !ids.length ||
    ids.some((id) => !/^[a-z][a-z0-9_]*$/.test(id)) ||
    new Set(ids).size !== ids.length
  )
    throw Error(
      "INVALID_SERVER_CHECKS: Declare unique public static void test_name(Probe p) methods with lowercase IDs in ServerChecks.java.",
    );
  const rows = new Map<string, string[]>();
  for (const m of code.matchAll(
    /\bpublic\s+static\s+void\s+(\w+)\s*\(\s*Probe\s+(\w+)\s*\)\s*\{/g,
  )) {
    let depth = 1;
    const start = m.index + m[0].length;
    let end = start;
    while (depth && end < code.length) {
      const c = code[end++];
      if (c === "{") depth++;
      if (c === "}") depth--;
    }
    const body = code.slice(start, end);
    const names = Array.from(
      body.matchAll(/\b(\w+)\s*\.\s*check\s*\(\s*"([A-Za-z0-9_.-]+)"\s*,/g),
    )
      .filter((a) => a[1] === m[2])
      .map((a) => a[2]);
    if (
      depth ||
      !names.length ||
      names.length !== new Set(names).size ||
      names.length !== (body.match(/\.\s*check\s*\(/g) ?? []).length
    )
      throw Error(
        "INVALID_SERVER_ASSERTIONS: Use unique literal IDs [A-Za-z0-9_.-]+ in " +
          m[2] +
          ".check calls inside " +
          m[1] +
          ".",
      );
    rows.set(m[1], names);
  }
  assert.equal(rows.size, ids.length, "INVALID_SERVER_METHOD_BODY");
  return rows;
}
export function serverAssertions(source: string) {
  return [...declarations(source)].flatMap(([id, names]) =>
    names.map((name) => id + "/" + name),
  );
}
export function serverChecks(source: string) {
  return [...declarations(source).keys()];
}
function diagnostics(output: string) {
  return output
    .split(/\r?\n/)
    .filter(
      (line) =>
        /^(> Task :|BUILD (SUCCESSFUL|FAILED))|\.java:\d+: error:|What went wrong:|Could not resolve |No cached version |GameTestServer\/\]:|GameTestAssertException/.test(
          line,
        ) &&
        !/token|password|secret|session|authorization|https?:\/\//i.test(line),
    )
    .join("\n");
}

export async function runServerCheck(
  o: Options & {
    paths: Awaited<ReturnType<typeof developmentPaths>>;
    offline: boolean;
    signal?: AbortSignal;
  },
) {
  const { folder, root, checks, artifact, paths } = o;
  const source = readFile(join(root, ".preview", "ServerChecks.java"));
  assert.deepEqual(serverChecks(source.toString()), checks);
  fs.writeFileSync(join(folder, "ServerChecks.java"), source, { flag: "wx" });
  const data = readFile(artifact.jar);
  assert.equal(hash(data), artifact.jarSha256, "JAR_DIGEST_MISMATCH");
  if (o.offline) {
    const missing = gameTestMissing(paths.gradleHome);
    if (missing.length)
      throw Error("OFFLINE_GAME_TEST_MISSING: " + missing.join(", "));
  }
  const work = fs.mkdtempSync(join(paths.buildRoot, "gt-"));
  const run = join(work, "run");
  try {
    fs.cpSync(template, work, { recursive: true });
    const src = join(work, "src/main/java/dev/gameragent/checks");
    fs.writeFileSync(join(src, "ServerChecks.java"), source);
    fs.writeFileSync(
      join(src, "Cases.java"),
      `package dev.gameragent.checks;
import net.neoforged.neoforge.gametest.*;
import net.minecraft.gametest.framework.*;
@GameTestHolder("pi_world_check")
@PrefixGameTestTemplate(false)
public class Cases {
${checks
  .map(
    (id) => `@GameTest(template="empty",timeoutTicks=600)
 public static void ${id}(GameTestHelper h) { Probe.run(h,"${id}",ServerChecks::${id}); }`,
  )
  .join("\n")}
}`,
    );
    fs.mkdirSync(join(run, "mods"), { recursive: true });
    const jar = join(run, "mods", basename(artifact.jar));
    fs.writeFileSync(jar, data);
    const result = await runGradle(
      paths,
      work,
      [...(o.offline ? ["--offline"] : []), "runGameTestServer"],
      o.signal,
      { PI_GT_RUN: o.runId, PI_GT_MOD: artifact.modId },
    );
    const output = diagnostics(result.stdout + "\n" + result.stderr);
    fs.writeFileSync(join(folder, "gradle.log"), output);
    fs.writeFileSync(
      join(folder, "process.json"),
      JSON.stringify({ code: result.code, jar: fs.realpathSync.native(jar) }),
    );
    const log = join(run, "logs/latest.log");
    if (fs.existsSync(log))
      fs.writeFileSync(
        join(folder, "latest.log"),
        diagnostics(readFile(log).toString()),
      );
    for (const name of fs.readdirSync(run))
      if (/^case-\w+\.json$/.test(name))
        fs.writeFileSync(join(folder, name), readFile(join(run, name)));
    if (result.code !== 0)
      throw Error(
        "GAME_TEST_FAILED: " +
          firstDiagnostic(output) +
          " See " +
          join(folder, "gradle.log"),
      );
    const missing = gameTestMissing(paths.gradleHome);
    if (missing.length)
      throw Error("INVALID_GAME_TEST_DEPENDENCIES: " + missing.join(", "));
    return verifyServerCheck(o);
  } finally {
    fs.rmSync(work, { recursive: true, force: true, maxRetries: 3 });
  }
}
export function verifyServerCheck(o: Options) {
  const { folder, root, checks, artifact } = o;
  const read = (file: string) => readFile(join(folder, file)).toString();
  const source = read("ServerChecks.java");
  assert.equal(
    hash(source),
    hash(readFile(join(root, ".preview/ServerChecks.java"))),
    "STALE_SERVER_SOURCE",
  );
  const required = declarations(source);
  assert.deepEqual(serverChecks(source), checks);
  const { code, jar } = JSON.parse(read("process.json"));
  assert.equal(code, 0);
  assert.equal(basename(jar), basename(artifact.jar));
  const log = read("latest.log");
  const gradle = read("gradle.log");
  assert.match(gradle, /BUILD SUCCESSFUL/);
  assert.deepEqual(
    Array.from(
      log.matchAll(/GameTestServer\/\]: =+ (\d+) GAME TESTS COMPLETE IN /g),
      (m) => Number(m[1]),
    ),
    [checks.length],
  );
  assert.deepEqual(
    Array.from(
      log.matchAll(/GameTestServer\/\]: All (\d+) required tests passed/g),
      (m) => Number(m[1]),
    ),
    [checks.length],
  );
  assert.deepEqual(
    fs
      .readdirSync(folder)
      .filter((f) => f.startsWith("case-"))
      .sort(),
    checks.map((id) => "case-" + id + ".json").sort(),
  );
  const cases = checks.map((test) => {
    const { observations, ...identity } = JSON.parse(
      read("case-" + test + ".json"),
    );
    assert.deepEqual(identity, {
      test,
      jar,
      runId: o.runId,
      modId: artifact.modId,
      version: artifact.version,
      jarSha256: artifact.jarSha256,
      headless: true,
      server: "net.minecraft.gametest.framework.GameTestServer",
    });
    assert(
      Array.isArray(observations) && observations.length > 0,
      "MISSING_OBSERVATIONS",
    );
    for (const row of observations)
      assert(
        typeof row.name === "string" &&
          row.name.trim() &&
          row.pass === true &&
          typeof row.actual === "string" &&
          row.actual === row.expected,
        "FAILED_OBSERVATION",
      );
    assert.deepEqual(
      observations.map((row) => row.name).sort(),
      required.get(test)?.sort(),
      "MISSING_SERVER_ASSERTION",
    );
    return { ...identity, observations };
  });
  return {
    status: "PASS",
    cases,
    logSha256: hash(log),
    gradleSha256: hash(gradle),
  };
}
