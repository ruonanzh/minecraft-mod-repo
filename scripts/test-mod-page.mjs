import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");
const manifest = JSON.parse(read("editors/minecraft_mod_page/.editor.tool.json"));
assert.equal(manifest.apiVersion, 1);
assert.equal(manifest.id, "minecraft_mod_page");
assert.equal(manifest.entry, "index.html");
assert.equal(manifest.mode, "edit");
const pagePath = "your_mods/Waystation Lamp/.preview/proposal.modpage.html";
const handles = (path) => manifest.match.some((pattern) => posix.matchesGlob(path, pattern));
assert.ok(handles("your_mods/Waystation Lamp/.preview/proposal.modpage.html"), "the editor still owns flat mod pages");
assert.deepEqual(manifest.match, ["your_mods/*/.preview/*.modpage.html"]);
for (const path of [
  "your_mods/Waystation Lamp/.preview/nested/notes.modpage.html",
  "your_mods/Waystation Lamp/.preview/other/result.modpage.html",
  "your_mods/Waystation Lamp/.preview/nested/extra/result.modpage.html",
  "your_mods/Waystation Lamp/assets/proposal.modpage.html",
  "reference/lamp/.preview/proposal.modpage.html",
]) {
  assert.ok(!handles(path), `the editor leaves this path alone: ${path}`);
}

const editor = read("editors/minecraft_mod_page/editor.js");
const translations = read("editors/minecraft_mod_page/editor-i18n.js");

const prompt = read(".pi/prompts/page-annotated.md");
assert.ok(prompt.includes("${1:-not supplied}"));
assert.match(prompt, /mod-page/);
assert.doesNotMatch(prompt, /candidate|pi-page-feedback|authoriz|confirm/i);
const pageSkill = read(".pi/skills/mod-page/SKILL.md");
assert.match(pageSkill, /(?:exactly|only) one candidate/i);
assert.match(pageSkill, /bound mod directory/);
assert.match(pageSkill, /ask.+which page/i);
assert.match(pageSkill, /same page.+consumed.+feedback/i);


const index = read("editors/minecraft_mod_page/index.html");
for (const text of ["刷新", "发送给 Agent", "批注", "替换"]) {
  assert.ok(index.includes(text), `editor index contains Chinese control: ${text}`);
}
for (const text of ["条批注", "正在发送…", "已重新载入", "选中文字后可以标批注"]) {
  assert.ok(translations.includes(text), `editor keeps the Simplified Chinese status: ${text}`);
}
assert.ok(index.indexOf('src="editor-i18n.js"') < index.indexOf('src="editor.js"'));

const bindings = [...index.matchAll(/data-text="(\w+)"/g)].map(([, text]) => ({
  dataset: { text },
  closest: () => null,
}));
const bodyContent = { dataset: { text: "pageOwnedKey" }, closest: () => true, textContent: "Original body" };
const marks = [];
const controls = [];
const elements = new Map();
const callbacks = new Map();
const outgoing = [];
const documentElement = { lang: "zh-CN", style: { setProperty() {} } };
const host = runInNewContext(`${translations}\n${editor}\n({ say, renderCount, get comments() { return comments; }, locales, messages, cardMessages })`, {
  document: {
    documentElement,
    body: { dataset: {} },
    title: "mod 页面",
    getElementById(id) {
      if (!elements.has(id)) {
        const listeners = new Map();
        elements.set(id, {
          listeners,
          addEventListener: (event, callback) => listeners.set(event, callback),
          replaceChildren() {},
          querySelectorAll: (selector) => selector === "mark[data-comment]" ? marks : controls,
        });
      }
      return elements.get(id);
    },
    querySelectorAll: () => [...bindings, bodyContent],
    addEventListener() {},
  },
  DOMParser: class {
    parseFromString() {
      return {
        querySelector: () => null,
        querySelectorAll: () => [],
        head: { querySelectorAll: () => [] },
        body: { childNodes: [] },
      };
    }
  },
  window: {
    parent: { postMessage: (message) => outgoing.push(message) },
    addEventListener: (event, callback) => callbacks.set(event, callback),
  },
});

assert.deepEqual([...host.locales].sort(), ["en-US", "zh-CN", "zh-TW"]);
for (const [key, row] of [...Object.entries(host.messages), ...Object.entries(host.cardMessages)]) {
  assert.equal(row.length, 3, `all locales translate ${key}`);
  assert.ok(row.every((text) => typeof text === "string" && text.length), `translations have text for ${key}`);
}
const message = (data) => callbacks.get("message")({ data });
const get = (id) => elements.get(id);
message({ type: "editor:init", writable: false });
assert.equal(documentElement.lang, "zh-CN", "legacy host opens in Simplified Chinese");
assert.equal(get("save").title, "这个文件在 mod 之外，不能写入。");

message({ type: "editor:theme", language: "en-US" });
assert.equal(documentElement.lang, "en-US");
assert.equal(get("state").textContent, "Loading page…");
assert.equal(bindings.find((element) => element.dataset.text === "save").textContent, "Send to Agent");
assert.equal(get("save").title, "This file is outside the mod and cannot be edited.");
assert.equal(outgoing.length, 1, "presentation updates do not re-read the page");

host.comments.push({ id: "c1", kind: "delete" });
marks.push({ dataset: { comment: "c1" }, title: "Delete" });
host.renderCount();
assert.equal(get("count").textContent, "1 annotation");
host.comments.push({ id: "c2", kind: "comment", text: "未送出的 draft" });
marks.push({ dataset: { comment: "c2" }, title: "未送出的 draft" });
host.say("selected", { kind: "comment", text: "未送出的 draft" });
assert.equal(get("state").textContent, "Comment: 未送出的 draft");
message({ type: "editor:theme", language: "zh-TW" });
assert.equal(documentElement.lang, "zh-TW");
assert.equal(get("state").textContent, "註解：未送出的 draft");
assert.equal(get("count").textContent, "2 則註解");
assert.equal(marks[0].title, "刪除");
assert.equal(marks[1].title, "未送出的 draft");
assert.equal(bodyContent.textContent, "Original body");

message({ type: "editor:error", requestId: outgoing[0].requestId, code: "TOO_LARGE" });
assert.equal(get("state").textContent, "頁面檔案太大，無法開啟。");
message({ type: "editor:theme" });
assert.equal(documentElement.lang, "zh-TW", "theme updates from legacy hosts omit language");
message({ type: "editor:theme", language: "zh-CN" });
assert.equal(get("state").textContent, "页面文件太大，无法打开。");
assert.equal(get("count").textContent, "2 条批注");
assert.equal(outgoing.length, 1);

const promptForm = get("prompt");
const promptText = get("promptText");
promptForm.hidden = false;
promptForm.contains = (target) => target === promptText;
promptText.value = "Uncommitted draft";
const focusout = promptForm.listeners.get("focusout");
focusout({ relatedTarget: null });
message({ type: "editor:theme", language: "en-US" });
assert.equal(promptForm.hidden, false, "focus leaving the iframe for Settings preserves the open prompt");
assert.equal(promptText.value, "Uncommitted draft");
focusout({ relatedTarget: {} });
assert.equal(promptForm.hidden, true, "focus moving outside the prompt within the editor still closes it");

marks.length = 0;
const feedback = { type: "textarea", value: "", getAttribute: () => "lighting" };
controls.push(feedback);
message({ type: "editor:init", writable: true, file: { path: pagePath } });
message({
  type: "editor:fileContent",
  requestId: outgoing.at(-1).requestId,
  data: '<html><body><textarea name="lighting"></textarea></body></html>',
  revision: "r1",
});
feedback.value = "</script><script>alert(1)</script>";
const handoff = get("save").listeners.get("click")();
const save = outgoing.at(-1);
assert.equal(save.type, "editor:save");
assert.equal(save.baseRevision, "r1");
const block = save.data.match(/<script[^>]*id="pi-page-feedback"[^>]*>([\s\S]*?)<\/script>/);
assert.equal(JSON.parse(block[1]).controls["lighting"], feedback.value);
assert.ok(!block[1].includes("<"));
assert.equal(outgoing.some(m => m.type === "editor:sendPrompt"), false);
feedback.value = "new draft";
message({ type: "editor:fileChanged" });
message({ type: "editor:saved", requestId: save.requestId, revision: "r2" });
await new Promise((resolve) => setImmediate(resolve));
const promptRequest = outgoing.findLast(m => m.type === "editor:sendPrompt");
assert.equal(promptRequest.type, "editor:sendPrompt");
assert.equal(promptRequest.text, `/page-annotated ${JSON.stringify(pagePath)}`);
message({ type: "editor:sent", requestId: promptRequest.requestId });
await handoff;
const external = revision => {
  message({ type: "editor:fileChanged" });
  const read = outgoing.findLast(m => m.type === "editor:readFile");
  message({ type: "editor:fileContent", requestId: read.requestId, revision, data: "<body>new</body>" });
};
external("r2");
assert.equal(get("save").disabled, false);
external("r3");
assert.equal(feedback.value, "new draft");
assert.match(get("state").textContent, /draft/i);
assert.equal(get("save").disabled, true);
get("reload").listeners.get("click")();
message({type:"editor:fileContent", requestId: outgoing.at(-1).requestId, revision:"r3", data:"<body>new</body>"});
feedback.value = "choice";
const failed = get("save").listeners.get("click")();
const attempt = outgoing.at(-1);
assert.equal(attempt.baseRevision,"r3");
message({type:"editor:error", requestId:attempt.requestId, code:"CONFLICT"});
await failed;
assert.equal(outgoing.filter(m => m.type === "editor:sendPrompt").length, 1);
assert.equal(get("save").disabled,true);
// A clean reload must consume the old feedback, including previously saved choices.
const reload = (revision, data) => {
  get("reload").listeners.get("click")();
  const read = outgoing.findLast(m => m.type === "editor:readFile");
  message({type:"editor:fileContent", requestId: read.requestId, revision, data});
};
reload("r4", save.data);
assert.equal(feedback.value, "</script><script>alert(1)</script>");
host.comments.push({id:"test",kind:"delete",quote:"line"});
external("r5");
assert.equal(host.comments.length, 1);
assert.equal(get("save").disabled, true);
reload("r5", "<body>updated</body>");
assert.equal(host.comments.length, 0);
assert.equal(get("save").disabled, false);
feedback.value = "unsaved";
get("page").listeners.get("input")();
assert.equal(outgoing.at(-1).dirty, true);
external("r6");
assert.equal(feedback.value, "unsaved");
assert.equal(get("save").disabled, true);
reload("r6", "<body>new</body>");
assert.equal(outgoing.at(-1).dirty, false);
message({type:"editor:fileChanged"});
const stale = outgoing.at(-1);
external("r7");
message({type:"editor:fileContent",requestId:stale.requestId,revision:"r6",data:save.data});
assert.equal(feedback.value,"unsaved", "late replies cannot restore old choices");
get("reload").listeners.get("click")();
const slow = outgoing.at(-1);
feedback.value = "edited during read";
message({type:"editor:fileContent",requestId:slow.requestId,revision:"r8",data:save.data});
assert.equal(feedback.value,"edited during read");
assert.equal(get("save").disabled,true);
reload("r8","<body>updated</body>");
const checkbox = (name, value) => ({type:"checkbox", getAttribute: () => name, value, checked:false});
const first = checkbox("locations", "road");
const second = checkbox("locations", "station");
const single = checkbox("sound", "yes");
controls.push(first, second, single);
reload("r8", "<body></body>");
const absolute = "D:\\test folder\\" + pagePath.replaceAll("/", "\\");
message({type:"editor:init", writable:true, file:{path:absolute}});
assert.equal(outgoing.at(-1).type, "editor:readFile");
assert.equal(outgoing.at(-1).path, undefined, "read the opened page, not a mod-relative asset");
message({type:"editor:fileContent", requestId:outgoing.at(-1).requestId, revision:"r9", data:"<body></body>"});
const model = "src/main/resources/assets/lantern/models/block/hanging/lamp.json";
function clickLink(href) {
  const start = outgoing.length;
  let prevented = false;
  const anchor = { getAttribute: () => href };
  get("page").listeners.get("click")({
    target: { closest: selector => selector === "a[href]" ? anchor : null },
    preventDefault() { prevented = true; },
  });
  return { prevented, opened: outgoing.slice(start).filter(m => m.type === "editor:openFile").map(m => m.path) };
}
for (const href of ["../" + model, "your_mods/Waystation%20Lamp/" + model]) {
  assert.deepEqual(clickLink(href), { prevented: true, opened: [model] }, href);
}
const recipe = "src/main/resources/data/lantern/recipe/items/wick.json";
for (const [href, path] of [
  ["../" + recipe, recipe],
  ["../" + model.replace("models", "blockstates"), model.replace("models", "blockstates")],
  ["../" + recipe.replace("recipe", "loot_table"), recipe.replace("recipe", "loot_table")],
  ["your_mods/Waystation%20Lamp/" + recipe, recipe],
  ["art-wick.modpage.html", ".preview/art-wick.modpage.html"],
  ["../structures/red%20house.nbt", "structures/red house.nbt"],
    ["../art/pond%20duck.bbmodel", "art/pond duck.bbmodel"],
    ["your_mods/Waystation%20Lamp/art/duck.bbmodel", "art/duck.bbmodel"],
  ["./art%20card.modpage.html", ".preview/art card.modpage.html"],
  ["test-runs/one/client/evidence/view.png", ".preview/test-runs/one/client/evidence/view.png"],
  ["../src/main/java/dev/example/Main.java", "src/main/java/dev/example/Main.java"],
  ["../src/main/resources/META-INF/neoforge.mods.toml", "src/main/resources/META-INF/neoforge.mods.toml"],
  ["Behavior.java", ".preview/Behavior.java"],
  ["test-runs/one/verdict.json", ".preview/test-runs/one/verdict.json"],
  ["test-runs/one/client/report.json", ".preview/test-runs/one/client/report.json"],
]) {
  assert.deepEqual(clickLink(href), { prevented: true, opened: [path] }, href);
}
assert.equal(manifest.readScope, "mod");
for (const href of [
  "your_mods/other/.preview/art.modpage.html",
  "../../other/.preview/art.modpage.html",
  "../" + recipe.replace("items", "%2e%2e"),
  "nested/art.modpage.html",
  "../../other/src/main/java/Main.java",
    "../../other/art/duck.bbmodel",
    "your_mods/other/art/duck.bbmodel",
  "test-runs/one/../../outside.json",
  "../build/install.bat",
  "file:///C:/test.png",
  "//example.org/view.png",
  "%2e%2e%2foutside.png",
  "your_mods/other/" + model,
  "../../other/" + model,
  "../" + model.replace("hanging", "%2e%2e"),
  "../" + model.replace("models", "blockstates").replace(".json", ".exe"),
  "https://example.com/" + model,
]) {
  assert.deepEqual(clickLink(href), { prevented: true, opened: [] }, href);
}
assert.deepEqual(clickLink("#notes"), { prevented: false, opened: [] });
second.checked = single.checked = true;
const round = async revision => {
  const pending = get("save").listeners.get("click")();
  const write = outgoing.at(-1);
  assert.equal(write.type, "editor:save");
  message({type:"editor:saved", requestId:write.requestId, revision});
  await new Promise(resolve => setImmediate(resolve));
  const command = outgoing.at(-1);
  assert.equal(command.text, '/page-annotated "D:/test folder/' + pagePath + '"');
  message({type:"editor:sent", requestId:command.requestId});
  await pending;
  return write.data;
};
const choices = html => JSON.parse(html.match(/id="pi-page-feedback">([\s\S]*?)<\/script>/)[1]).controls;
const one = await round("r10");
assert.deepEqual(choices(one).locations, ["station"]);
assert.equal(choices(one).sound, "yes");
first.checked = true;
const both = await round("r11");
assert.deepEqual(choices(both).locations, ["road","station"]);
first.checked = second.checked = false;
reload("r11", both);
assert.ok(first.checked && second.checked);
get("page").listeners.get("input")();
assert.equal(outgoing.findLast(m => m.type === "editor:dirty").dirty, false);
first.checked = false;
external("r12");
assert.equal(get("save").disabled, true);
assert.ok(!first.checked && second.checked);
reload("r12", one);
second.checked = false;
assert.deepEqual(choices(await round("r13")).locations, []);
message({type:"editor:init", writable:false, file:{path: pagePath}});
message({type:"editor:fileContent",requestId:outgoing.at(-1).requestId,revision:"r6",data:"<body>new</body>"});
assert.equal(get("save").disabled, true);
assert.equal(feedback.disabled, true);
const before = outgoing.length;
await get("save").listeners.get("click")();
assert.equal(outgoing.length,before);
console.log("PASS: localized mod page, escaped feedback, conflicts and save handshake");
