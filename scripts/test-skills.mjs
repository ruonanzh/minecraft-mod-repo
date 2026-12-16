import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { initMod } from "../.pi/lib/mod-build.ts";
import { scenario } from "../.pi/lib/client-check-evidence.ts";

function skill(name) {
  const body = readFileSync(`.pi/skills/${name}/SKILL.md`, "utf8");
  assert.ok(body.startsWith(`---\nname: ${name}\n`) || body.startsWith(`---\r\nname: ${name}\r\n`));
  assert.doesNotMatch(body, /GDPatch|Godot|Steam|sts2_mod_page|aota_mod_page|[A-Z]:\\/);
  return body;
}

const creator = skill("mod-creator");
assert.match(creator, /Game Helper.+cannot use `inspect_game_code`/);
assert.match(creator, /authorized shell.+`bash` or `powershell`/);
assert.match(creator, /neither shell.+stop/i);
const page = skill("mod-page");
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
assert.match(installer, /installation or uninstallation only.+other file changes.+report in text only/);
assert.match(installer, /install_mod.+receipt.+other files unchanged/);
assert.match(installer, /update the result page.+only if.+permits page edits.+writable/);
assert.doesNotMatch(installer, /Update the result page through `mod-page` when writable/i);
assert.match(skill("how-to-speak"), /multiplayer/);
for (const body of [creator, installer]) {
  assert.doesNotMatch(body, /pi[_-]lamp|waystation|title-clock|--scenario|run\.ts |\x60\w+:\w+/im);
  assert.match(body, /validate_mod/);
  assert.match(body, /main JAR digest/);
  assert.doesNotMatch(body, /confirmed proposal/i);
  assert.match(body, /request.+(preserve|retain|keep)/i);
}
for (const term of ["create_mod_folder", "docs/INDEX.md",
  "behavior-checks.md", "player edits", "source file", "your_mods/", "existing project"]) {
  assert.ok(creator.includes(term), term);
}
assert.match(creator, /first version.+proposal.+confirm/i);
assert.match(creator, /^(?=.*existing mod)(?=.*\bimplement\b)(?=.*\bdirectly\b)/im);
assert.doesNotMatch(creator, /each revision.+proposal|every change.+confirm/i);
const index = readFileSync("docs/INDEX.md", "utf8");
for (const topic of ["minecraft/items-blocks", "minecraft/resources", "minecraft/recipes", "minecraft/loot",
  "neoforge/events", "neoforge/registries", "tools/moddevgradle"]) {
  const path = "wiki/" + topic + ".md";
  assert.ok(index.includes("(" + path + ")"), path);
  const article = readFileSync("docs/" + path, "utf8");
  assert.match(article, /1\.21\.1/);
  assert.match(article, /\d{4}-\d{2}-\d{2}/);
  assert.match(article, /https:\/\//);
}
const reference = readFileSync("docs/wiki/tools/moddevgradle.md", "utf8");
const docs = [reference, readFileSync("docs/behavior-checks.md", "utf8")];
const actions = new Set();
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
      const plan = scenario(args.filter(arg => arg !== "--offline"));
      assert.ok(plan.id);
    } else assert.fail(line);
  }
  assert.deepEqual(actions, new Set(["init", "build", "test"]));
} finally {
  rmdirSync(join(project, "src"));
  rmdirSync(project);
  rmdirSync(join(cwd, "your_mods"));
  rmdirSync(cwd);
}
console.log("PASS skill boundaries, wiki references and optional example arguments");
