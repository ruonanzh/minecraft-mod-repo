import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { initMod } from "../.pi/lib/mod-build.ts";
import { after } from "node:test";
import { testPlan } from "../.pi/lib/test-evidence.ts";
import { project as fixture } from "./mod-artifact-fixture.mjs";

function skill(name) {
  const body = readFileSync(`.pi/skills/${name}/SKILL.md`, "utf8");
  assert.ok(body.startsWith(`---\nname: ${name}\n`) || body.startsWith(`---\r\nname: ${name}\r\n`));
  assert.doesNotMatch(body, /GDPatch|Godot|Steam|sts2_mod_page|aota_mod_page|[A-Z]:\\/);
  return body;
}

const creator = skill("mod-creator");
assert.ok(creator.includes("](../../../docs/entities/trading.md#resident-merchant)"));
assert.match(creator, /`inspect_game_code` with `bytecode`/);
for (const name of ["inspect_game_api", "inspect_game_code", "inspect_game_data"]) {
  assert(creator.split("\n").some(line => line.includes("Game Helper cannot use") && line.includes(name)));
}
assert.match(skill("minecraft-builder-skill"), /`inspect_game_data` with `block_states`/);
assert.match(creator, /authorized shell.+`bash` or `powershell`/);
assert.match(creator, /neither shell.+stop/i);
const page = skill("mod-page");
for (const entry of [creator, skill("minecraft-builder-skill")]) {
  assert.ok(entry.includes("](../world-generation/SKILL.md)"), "Natural generation needs a skill link from both entry points.");
}
const generation = skill("world-generation");
assert.match(generation, /inspect_game_data/);
assert.match(generation, /new chunks/i);
assert.match(generation, /world-structure/);
assert.match(generation, /(?:player|authoriz).*(?:test|check)|(?:test|check).*(?:player|authoriz)/i);
assert.match(page, /natural generation.*JAR/i);
const models = skill("block-model");
assert.ok(creator.includes("](../block-model/SKILL.md)"));
assert.match(models, /preview_model/);
assert.match(models, /\bchat\b/i);
assert.match(models, /result page/i);
assert.match(page, /models\//);
assert.match(page, /Show only choices relevant to this request\. Explain what the player will notice for each choice\./);
assert.doesNotMatch(page, /For a lamp proposal/i);
assert.match(page, /controls\[name\].+string array.+\[\]/);
assert.match(page, /single checkbox.+empty string/);
assert.match(page, /forward slashes.+Windows/);
assert.match(page, /zh-CN.+en-US.+zh-TW/);
assert.match(page, /^(?=.*result)(?=.*mod-creator)(?=.*\bimplement\b)(?=.*\bdirectly\b)/im);
assert.match(page, /proposal.+only.+proposal/i);
assert.match(page, /changed.+(reread|read again).+feedback/i);
assert.doesNotMatch(page, /confirm|authoriz|result.+return to the proposal/i);
assert.doesNotMatch(readFileSync("AGENTS.md", "utf8"), /^## Rules|proposal|confirm|^\d+\./im);
assert.match(page, /## Read feedback and revise[\s\S]+pi-page-feedback[\s\S]+same page/);
assert.match(page, /\.preview\/.+\.modpage\.html/);
const installer = skill("mod-installer");
assert.match(installer, /install_mod.+main JAR.+receipt/i);
assert.doesNotMatch(installer, /report in text only/i);
assert.doesNotMatch(installer, /result page|mod-page/i);
assert.match(creator, /result page.+mod-page/i);
assert.match(page, /Art Card/i);
assert.match(page, /recipe\/.+\.json/i);
const speech = skill("how-to-speak");
assert.match(speech, /one sentence.+reply in chat.+no mod page/i);
assert.match(speech, /result page.+final reply|final reply.+result page/i);
assert.match(speech, /!\[.+?\]\(your_mods\/.+\.png\)\s+\[.+?\]\(your_mods\/.+\.modpage\.html\)/);
assert.match(skill("how-to-speak"), /Isolated client[\s\S]+multiplayer/);
assert.match(creator, /By default, deliver without launching Minecraft or writing gameplay tests/);
assert.match(creator, /Run isolated .+when the player requests them/);
assert.match(installer, /validated build.+without a client run/i);
assert.match(installer, /Do not install.+known gameplay failure/);
const setup = skill("setup-workspace");
for (const body of [setup, creator, installer]) assert.doesNotMatch(body, /GameTest|target=|mode=|--both/i);
assert.match(setup, /read-only.+check_game_paths.+check_runtime/);
assert.match(setup, /install_runtime.+without arguments/);
assert.match(setup, /After installation.+check_game_paths.+check_runtime/);
assert.match(setup, /Require an `actual` instance/);
assert.match(setup, /retrying\..+wait for the player/);
assert.match(setup, /ModLens and Zod archives without a graphical launch/);
assert.ok(setup.includes("](../../../docs/runtime-dependencies.md)"));
for (const guide of ["npc", "trading"]) {
  const path = "entities/" + guide + ".md";
  assert.ok(creator.includes("](../../../docs/" + path + ")"), path);
  assert.ok(readFileSync("docs/INDEX.md", "utf8").includes("](" + path + ")"), path);
}
assert.ok(generation.includes("](../../../reference/waystation_merchant/build.mjs)"));
for (const body of [creator, installer]) {
  // Links to worked examples are navigation. Keep scenario instructions out of the workflow.
  const prose = body.replace(/\[[^\]\n]+ example\]\(\.\.\/\.\.\/\.\.\/docs\/[\w/-]+\.md#[\w-]+\)/gi, "");
  assert.doesNotMatch(prose, /pi[_-]lamp|waystation|title-clock/im);
  assert.doesNotMatch(body, /--scenario|run\.ts /im);
  // A building brief can identify the resources shared with the builder.
  const workflow = body.replace(/^\*\*Example of a building request\*\*\r?\n\r?\n- .+(?:\r?\n  .+)*/m, "");
  assert.doesNotMatch(workflow, /\x60\w+:\w+/i);
  assert.match(body, /validate_mod/);
  assert.doesNotMatch(body, /withhold installation until evidence|require a complete pass/i);
  assert.doesNotMatch(body, /confirmed proposal/i);
  assert.match(body, /(?:request|player action|player's goal).+(preserve|retain|keep)/i);
}
for (const file of ["INDEX.md", "project-commands.md", "behavior-checks.md"]) {
  assert.ok(creator.includes("](../../../docs/" + file + ")"), file);
}
assert.doesNotMatch(creator, /\]\(\.\.\/\.\.\/\.\.\/docs\/wiki\//);
for (const term of ["create_mod_folder", "existing project"]) {
  assert.ok(creator.includes(term), term);
}
assert.match(creator, /preserve unrelated player (?:edits|changes)/i);
assert.match(creator, /gameplay tests, installation and import require separate authorization/i);
assert.match(skill("world-structure"), /keep import separate from the design proposal/i);
assert.match(creator, /install or import only when the player explicitly (?:requests|approves)/i);
assert.match(creator, /do not ask again.+already authorized/i);
assert.match(creator, /first version.+proposal.+confirm/i);
assert.match(creator, /^(?=.*existing mod)(?=.*\bimplement\b)(?=.*\bdirectly\b)/im);
assert.doesNotMatch(creator, /each revision.+proposal|every change.+confirm/i);
const index = readFileSync("docs/INDEX.md", "utf8");
assert.equal(index.match(/\]\(project-commands\.md\)/g)?.length, 1);
assert.equal(index.match(/\]\(runtime-dependencies\.md\)/g)?.length, 1);
assert.match(index, /\]\(wiki\/neoforged\/versioned_docs\/version-1\.21\.1\//);
const reference = readFileSync("docs/project-commands.md", "utf8");
assert.match(reference, /1\.21\.1/);
assert.match(reference, /\d{4}-\d{2}-\d{2}/);
assert.match(reference, /https:\/\//);
const docs = [reference, readFileSync("docs/behavior-checks.md", "utf8")];
const actions = new Set();
const modes = new Set();
const sample = fixture({ after });
sample.build();
sample.put(".preview/Behavior.java", "class Behavior {}");
const cwd = mkdtempSync(join(tmpdir(), "skill-commands-"));
const project = join(cwd, "your_mods", "sample");
mkdirSync(join(project, "src"), { recursive: true });
try {
  for (const line of docs.join("\n").split(/\r?\n/).filter(line => line.startsWith("node "))) {
    const [, script, action, name, ...args] = line.match(/"[^"]*"|[^\s"]+/g).map(s => s.replaceAll('"', ""));
    assert.equal(script, "tools/mod-dev/run.ts");
    assert.match(name, /^(NAME|<name>)$/);
    actions.add(action);
    if (action === "init") {
      assert.ok(args.length <= 2);
      // The existing source directory stops initialization after argument checks.
      await assert.rejects(initMod(cwd, "sample", ...args), /PROJECT_EXISTS/);
    } else if (action === "build") {
      parseArgs({ args, options: { offline: { type: "boolean" } } });
    } else if (action === "test") {
      const plan = await testPlan(sample.mod, "sample", args);
      if (args.includes("--scenario")) modes.add(plan.client.scenario.id);
      else if (plan.client) modes.add("client");
      else assert.fail(line);
    } else assert.fail(line);
  }
  assert.deepEqual(actions, new Set(["init", "build", "test"]));
  assert.deepEqual(modes, new Set(["client", "behavior", "title-clock", "waystation-lamp"]));
} finally {
  rmdirSync(join(project, "src"));
  rmdirSync(project);
  rmdirSync(join(cwd, "your_mods"));
  rmdirSync(cwd);
}
console.log("PASS skill boundaries, wiki references and optional example arguments");
