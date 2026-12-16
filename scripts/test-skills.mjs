import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
assert.match(creator, /create_mod_folder[\s\S]+only the proposal[\s\S]+explicit confirmation[\s\S]+run.ts init/);
assert.match(creator, /run.ts build[\s\S]+validate_mod[\s\S]+run.ts test/);
const commands = [...creator.matchAll(/^node tools\/mod-dev\/run\.ts test NAME (.+)$/gm)];
const plans = commands.map(([, args]) =>
  scenario(args.replace(" --offline", "").match(/"[^"]+"|\S+/g).map(s => s.replaceAll('"', ""))),
);
assert.equal(plans.length, 6);
assert.equal(plans[0].label, "Hello Pi");
assert.deepEqual(plans[1], { id: "waystation-lamp", block: "pi_lamp:waystation_lamp", recipe: "pi_lamp:waystation_lamp", light: 15, metal: "minecraft:copper_ingot" });
assert.deepEqual(plans[2], { ...plans[1], light: 10 });
assert.deepEqual(plans[3], { ...plans[1], metal: "minecraft:iron_ingot" });
assert.deepEqual(plans.slice(4), ["minecraft:paper", "minecraft:feather"].map(trigger => ({ id: "station-coordinates", trigger })));
for (const name of ["interaction", "recipe-loot", "texture-model", "item-block"]) {
  assert.ok(creator.includes("`" + name + "`"));
  assert.match(skill(name), /## Inputs[\s\S]+## Procedure[\s\S]+## Acceptance[\s\S]+## Recovery/);
}
assert.match(creator, /init NAME blank station_coordinates/);
assert.match(skill("interaction"), /Items\.PAPER.+Items\.FEATHER/);
assert.match(skill("texture-model"), /run.ts tint-pane NAME/);
assert.match(creator, /existing project, skip initialization/);
assert.match(creator, /no scenario covers the change, report it as unverified/);
const page = skill("mod-page");
assert.match(page, /controls\[name\].+string array.+\[\]/);
assert.match(page, /single checkbox.+empty string/);
assert.match(page, /forward slashes.+Windows/);
assert.match(page, /zh-CN.+en-US.+zh-TW/);
assert.match(page, /result feedback.+return to the proposal/);
assert.match(page, /Feedback alone never authorizes implementation/);
assert.match(page, /## Read feedback and revise[\s\S]+pi-page-feedback[\s\S]+same page/);
assert.match(page, /\.preview\/.+\.modpage\.html/);
const installer = skill("mod-installer");
assert.match(skill("interaction"), /freshly initialized `blank` project.+unchanged[\s\S]+existing project.+only the trigger.+Never copy/);
assert.match(skill("item-block"), /Save.+lit.+Reopen the same isolated world.+light level/);
assert.match(installer, /each requested side.+every required scenario[\s\S]+current main JAR.+dependency digests/);
assert.match(installer, /installation or uninstallation only.+other file changes.+report in text only/);
assert.match(installer, /install_mod.+receipt.+other files unchanged/);
assert.match(installer, /update the result page.+only if.+permits page edits.+writable/);
assert.doesNotMatch(installer, /Update the result page through `mod-page` when writable/i);
assert.match(installer, /validate_mod[\s\S]+client test[\s\S]+action=install[\s\S]+action=uninstall/);
assert.match(skill("how-to-speak"), /multiplayer/);
console.log("PASS player workflows and client scenario arguments");
