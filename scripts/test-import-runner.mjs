import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runImport } from "../tools/client-check/import.mjs";

function fixture(t) {
  const cwd = fs.mkdtempSync(join(tmpdir(), "mc-import test-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const gameDir = join(cwd, "play");
  const folder = join(gameDir, ".pi-import-one");
  fs.mkdirSync(join(folder, "saves/Copy"), { recursive: true });
  fs.writeFileSync(join(folder, "saves/Copy/level.dat"), "level");
  fs.writeFileSync(join(folder, "structure.nbt"), "template");
  fs.writeFileSync(
    join(cwd, ".gamer-agent.local.json"),
    JSON.stringify({ binding: { gameDir, launcherRoot: cwd } }),
  );
  return {
    cwd,
    folder,
    at: [-55, 67, -2],
    rotation: 270,
    dimension: "the_nether",
    name: "远山 - 新世界",
  };
}

function finished(folder, patch = {}) {
  fs.writeFileSync(
    join(folder, "import-result.json"),
    JSON.stringify({ saved: true, stopped: true, joins: 0, ...patch }),
  );
  return { code: 0 };
}

test("the import runner sends the saved site and requires clean server shutdown", async (t) => {
  const job = fixture(t);
  const result = await runImport(job, async ({ folder }) => {
    const plan = JSON.parse(fs.readFileSync(join(folder, "import-plan.json")));
    assert.deepEqual(plan, {
      name: job.name,
      dimension: job.dimension,
      rotation: 270,
      at: job.at,
    });
    return finished(folder);
  });
  assert.equal(result.saved, true);
  await assert.rejects(runImport(job), /IMPORT_DIRECTORY/);
});

test("a login, a partial save or a client error cannot publish a copy", async (t) => {
  for (const bad of [{ joins: 1 }, { saved: false }, { stopped: false }]) {
    const job = fixture(t);
    await assert.rejects(
      runImport(job, async ({ folder }) => finished(folder, bad)),
      /IMPORT_FAILED/,
    );
  }
  await assert.rejects(
    runImport(fixture(t), async ({ folder }) =>
      finished(folder, { failure: "WORLD_CONFIRMATION_REQUIRED" }),
    ),
    /WORLD_CONFIRMATION_REQUIRED/,
  );
  await assert.rejects(
    runImport(fixture(t), async () => ({ code: 7 })),
    /IMPORT_FAILED/,
  );
});

test("the import runner refuses a real game directory, linked saves and cancelled work", async (t) => {
  const job = fixture(t);
  const gameDir = join(job.cwd, "play");
  const launch = () => assert.fail("Unexpected launch");
  for (const folder of [job.cwd, gameDir]) {
    await assert.rejects(
      runImport({ ...job, folder }, launch),
      /IMPORT_DIRECTORY/,
    );
    assert(!fs.existsSync(join(folder, "import-plan.json")));
  }
  await assert.rejects(
    runImport({ ...job, signal: AbortSignal.abort() }, launch),
    /abort/i,
  );
  fs.renameSync(join(job.folder, "saves"), join(gameDir, "saves"));
  fs.symlinkSync(
    join(gameDir, "saves"),
    join(job.folder, "saves"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await assert.rejects(runImport(job, launch), /IMPORT_DIRECTORY/);
});
