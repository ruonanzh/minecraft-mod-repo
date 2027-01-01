// Exercise the same sandbox and editor messages as Pi Desktop.
import assert from "node:assert/strict";
import { checkReviews, sendReviews } from "./model-editor/check-reviews.mjs";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { editorMatchesFile } from "../../pi-desktop/src/shared/editor-match.ts";
const dir = new URL("../editors/minecraft_entity/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL(".editor.tool.json", dir)));
const path = "your_mods/birds/art/duck.bbmodel";
assert.equal(manifest.mode, "edit"); // Pi requires this for editor:sendPrompt.
for (const file of [
  path,
  "your_mods/birds/duck.bbmodel",
  "your_mods/birds/.preview/v2/duck.bbmodel",
])
  assert.ok(editorMatchesFile(manifest.match, file));
for (const file of ["reference/pond_duck/art/duck.bbmodel", "your_mods/birds/art/duck.json"])
  assert.ok(!editorMatchesFile(manifest.match, file));
const duck = JSON.parse(
  readFileSync(new URL("../reference/pond_duck/art/duck.bbmodel", import.meta.url)),
);
const { chromium } = createRequire(new URL("../../pi-desktop/package.json", import.meta.url))(
  "playwright-core",
);
const browser = await chromium.launch({ channel: "chrome", args: ["--disable-webgl"] });
try {
  const page = await browser.newPage({ viewport: { width: 964, height: 680 } });
  const errors = [];
  page.setDefaultTimeout(5000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://entity.invalid/**", (r) => {
    const name = new URL(r.request().url()).pathname.slice(1);
    if (name === "host")
      return r.fulfill({
        contentType: "text/html",
        body: '<style>body{margin:0}iframe{width:100%;height:100%;border:0}</style><iframe sandbox="allow-scripts" src="index.html"></iframe>',
      });
    if (!["index.html", "style.css", "app.js"].includes(name)) return r.abort();
    return r.fulfill({ path: fileURLToPath(new URL(name, dir)) });
  });
  await page.goto("https://entity.invalid/host");
  await page.evaluate(
    ({ path, duck }) => {
      window.messages = [];
      window.sentFeedback = [];
      window.disk = duck;
      window.send = (type, data = {}) =>
        document.querySelector("iframe").contentWindow.postMessage({ type, ...data }, "*");
      window.init = (writable) =>
        send("editor:init", { file: { path }, writable, language: "zh-CN" });
      addEventListener("message", ({ data }) => {
        messages.push(data);
        const { requestId } = data;
        if (data.type === "editor:readFile")
          send("editor:fileContent", {
            requestId,
            encoding: "utf8",
            revision: String(messages.length),
            data: JSON.stringify(disk),
          });
        if (data.type === "editor:sendPrompt") {
          sentFeedback.push(data.text);
          if (!window.retried) send("editor:error", { requestId, code: "AGENT_BUSY" });
          else send("editor:sent", { requestId });
          window.retried = true;
        }
      });
      init(true);
    },
    { path, duck },
  );
  const f = page.frameLocator("iframe");
  const at = (selector) => f.locator(selector);
  await at('body[data-ready="1"]').waitFor();
  const canvas = at("canvas");
  const pixels = () => canvas.evaluate((el) => el.toDataURL());
  assert.equal(await at("#clip option").count(), 4);
  assert.equal(await at("[data-bone]").count(), 5);
  assert.ok(await at("#play").isDisabled());
  assert.ok(
    await canvas.evaluate((el) =>
      el
        .getContext("2d")
        .getImageData(0, 0, el.width, el.height)
        .data.some((v) => v),
    ),
  );
  const select = (value) => at("#clip").selectOption({ value });
  await select("idle");
  assert.match(await at("#annotate").textContent(), /当前批注：idle 动画第 0 秒的全身姿势/);
  assert.equal(await at("#annotate svg").count(), 1);
  assert.equal(await at("#clip option:checked").textContent(), "idle");
  assert.equal(await at('[data-bone="left_leg"]').innerText(), "left_leg");
  await select("walk");
  const still = await pixels();
  await at("#play").click();
  await at("#play[aria-pressed=true]").waitFor();
  await at("output").filter({ hasNotText: "0.00 /" }).waitFor();
  await at("#play").click();
  assert.notEqual(await pixels(), still);
  const seek = (v) =>
    at("#time").evaluate((el, v) => {
      el.value = v;
      el.dispatchEvent(new Event("input"));
    }, v);
  await seek("0.4");
  await at('[data-bone="left_leg"]').click();
  assert.equal(await at("#target").textContent(), "walk 动画第 0.4 秒的 left_leg");
  await at("#target").click();
  assert.equal(await at("#commentTarget").textContent(), "walk 动画第 0.4 秒的 left_leg");
  await at("#commentText").fill("Keep my note");
  await page.evaluate(() => send("editor:theme", { language: "zh-TW" }));
  await at('html[lang="zh-TW"]').waitFor();
  assert.equal(await at("#commentTarget").textContent(), "walk 動畫第 0.4 秒的 left_leg");
  assert.equal(await at("#commentTitle").textContent(), "新增註解");
  await page.evaluate(() => send("editor:theme", { language: "en-US" }));
  await at('html[lang="en-US"]').waitFor();
  assert.equal(await at("#commentTarget").textContent(), "walk at 0.4 s · left_leg");
  assert.equal(await at('[data-bone="left_leg"]').getAttribute("title"), "left_leg");
  assert.equal(await at("#commentText").inputValue(), "Keep my note");
  await page.evaluate(() => send("editor:theme", { language: "zh-CN" }));
  await at('html[lang="zh-CN"]').waitFor();
  await at("#commentCancel").click();
  const pose = await pixels();
  const note = "这一下左脚再抬高一点";
  await checkReviews(f, '[data-bone="right_leg"]', note);
  assert.match(await at("[data-target-note]").innerText(), /walk 动画第 0.4 秒的 left_leg/);
  await select("dip");
  await at("#play").click();
  await at("#play[aria-pressed=false]").waitFor();
  assert.equal(await at("#time").inputValue(), "0.6");
  await at("[data-target-note]").click();
  assert.equal(await at("#time").inputValue(), "0.4");
  assert.equal(await at("#clip").inputValue(), "walk");
  assert.equal(await at("#clip option:checked").textContent(), "walk");
  assert.equal(await pixels(), pose);
  const msg = await sendReviews(f, page);
  assert.ok(!msg.includes("right_leg"));
  for (const word of [note, "left_leg", "walk", "0.4", path, "°"])
    assert.ok(msg.includes(word), word);
  await canvas.click();
  assert.ok(await at("[data-bone][aria-pressed=true]").count());
  await at("#play").click();
  await canvas.click({ button: "right" });
  await at("#menuNote").click();
  assert.equal(await at("#play").getAttribute("aria-pressed"), "false");
  assert.match(await at("#commentTarget").innerText(), /walk 动画第 .* 秒/);
  await at("#commentCancel").click();
  const pausedAt = await at("#time").inputValue();
  await page.setViewportSize({ width: 360, height: 680 });
  const checkParts = async () => {
    const clipped = await at("[data-bone]").evaluateAll((buttons) =>
      buttons.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent),
    );
    assert.deepEqual(clipped, [], "Body parts must scroll rather than overlap");
  };
  await checkParts();
  await page.evaluate(() => send("editor:theme", { language: "en-US" }));
  await at('html[lang="en-US"]').waitFor();
  await checkParts();
  await page.evaluate(() => send("editor:theme", { language: "zh-CN" }));
  await at('html[lang="zh-CN"]').waitFor();
  await at("#note").fill("保留这条未发出的批注");
  await page.evaluate(() => {
    disk.name = "reloaded";
    send("editor:fileChanged");
  });
  await at("#refresh").click();
  await at("#status").filter({ hasText: "源文件已更新" }).waitFor({ state: "hidden" });
  assert.equal(await at("#time").inputValue(), pausedAt);
  assert.equal(await at("#clip").inputValue(), "walk");
  await page.evaluate(() => {
    disk.animations = [];
    send("editor:fileChanged");
  });
  await at("#refresh").click();
  await at("#clip option:nth-child(2)").waitFor({ state: "detached" });
  assert.equal(await at("#note").inputValue(), "保留这条未发出的批注");
  assert.ok(await at("#play").isDisabled());
  assert.ok(await at("body").evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.evaluate(() => {
    init(false);
    disk = {};
    send("editor:fileChanged");
  });
  await at("#refresh").click();
  await at("#error").waitFor();
  assert.ok(await at("#share").isDisabled());
  assert.deepEqual(await page.evaluate(() => messages.filter((m) => m.type === "editor:save")), []);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
