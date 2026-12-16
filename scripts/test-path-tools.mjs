import assert from "node:assert/strict";
import test from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { importTestExtension } from "./extension-test-stubs.mjs";

test("registered tools plan, check, preserve original selection and omit account data", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "mc-tools-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const tools = {};
  for (const name of ["check-game-paths", "set-game-dir", "try-set-game-dir"]) {
    const ext = await importTestExtension("../.pi/extensions/" + name + ".ts");
    ext.default({
      registerTool(tool) {
        tools[tool.name] = (params = {}, entries = []) =>
          tool.execute("", params, null, null, {
            cwd,
            sessionManager: { getEntries: () => entries },
          });
      },
    });
  }
  assert.equal((await tools.check_game_paths()).details.ok, false);
  const root = join(cwd, "launcher"),
    id = "1.21.1",
    dir = join(root, "versions", id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, id + ".json"),
    JSON.stringify({
      id,
      downloads: {
        client: {
          size: 3,
          sha1: createHash("sha1").update("jar").digest("hex"),
        },
      },
    }),
  );
  writeFileSync(join(dir, id + ".jar"), "jar");
  writeFileSync(
    join(root, "launcher_profiles.json"),
    JSON.stringify({ profiles: {}, authenticationDatabase: "secret" }),
  );
  const helper = [{ type: "custom", customType: "game-helper" }];
  await assert.rejects(
    tools.set_game_dir({ path: root }, helper),
    /ERR_READ_ONLY/,
  );
  await assert.rejects(tools.try_set_game_dir({}, helper), /ERR_READ_ONLY/);
  assert.equal((await tools.check_game_paths({}, helper)).details.ok, false);
  const selected = await tools.set_game_dir({ path: root });
  assert.equal(selected.details.ok, true);
  assert.equal(existsSync(selected.details.gameDir), false);
  assert.equal((await tools.set_game_dir({ path: cwd })).details.ok, false);
  for (const run of [tools.check_game_paths, tools.try_set_game_dir]) {
    const result = await run();
    assert.equal(result.details.ok, true);
    assert.equal(result.details.gameDir, selected.details.gameDir);
    assert.doesNotMatch(JSON.stringify(result), /secret/);
  }
  const existing = {
    name: "中文",
    lastVersionId: "1.21.1",
    type: "custom",
    gameDir: cwd,
    token: "secret",
  };
  const profiles = { "gamer-agent-neoforge-1211": existing };
  for (const file of [
    "launcher_profiles.json",
    "launcher_profiles_microsoft_store.json",
  ]) {
    writeFileSync(
      join(root, file),
      JSON.stringify({ profiles, account: "secret" }),
    );
  }
  for (const run of [tools.check_game_paths, tools.try_set_game_dir]) {
    const result = await run();
    assert.equal(result.details.reason, "PROFILE_KEY_TAKEN");
    assert.doesNotMatch(JSON.stringify(result), /secret/);
    const text = result.content[0].text;
    assert.match(
      text,
      /launcher_profiles.json, launcher_profiles_microsoft_store.json/,
    );
    assert.match(text, /NEXT: .*existing launcher profile/);
    assert.doesNotMatch(text, /[^\x00-\x7f]/);
  }
});
test("setup describes play and development checks before installation", async () => {
  const { readFileSync } = await import("node:fs");
  const skill = readFileSync(
    new URL("../.pi/skills/setup-workspace/SKILL.md", import.meta.url),
    "utf8",
  );
  for (const tool of [
    "try_set_game_dir",
    "set_game_dir",
    "check_game_paths",
    "check_runtime",
    "install_runtime",
  ])
    assert.ok(skill.includes("`" + tool + "`"), tool);
  assert.match(skill, /status requests.+read-only.+only .+check_game_paths.+check_runtime/i);
  assert.match(skill, /install_runtime.+same mode and target/i);
  assert.match(skill, /repeat (?=[^.]*check_game_paths)(?=[^.]*check_runtime)/i);
  for (const value of [
    "play",
    "development",
    "profileFile",
    "profileKey",
    "read-only",
  ])
    assert.ok(skill.includes(value));
});
