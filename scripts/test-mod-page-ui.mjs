import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { structureCard } from "../.pi/lib/structure.ts";
import { render } from "../tools/art-card/render.ts";

const { chromium } = createRequire(new URL("../../pi-desktop/package.json", import.meta.url))("playwright-core");
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
const screenshots = process.env.MC_PAGE_SCREENSHOTS;
const root = join(import.meta.dirname, "..");
const cwd = await mkdtemp(join(tmpdir(), "mc-page-"));
try {
  const modPath = join(cwd, "your_mods/sample");
  await mkdir(modPath, { recursive: true });
  const ctx = {
    cwd,
    sessionManager: {
      getHeader: () => ({}),
      getEntries: () => [{ type: "custom", customType: "mod", data: { modPath } }],
    },
  };
  const page = await browser.newPage({ viewport: { width: 1040, height: 1200 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(8000);
  await page.context().setOffline(true);
  const text = (selector) => page.locator(selector).textContent();
  async function screenshot(name) {
    if (screenshots) await page.screenshot({ path: join(screenshots, name + ".png") });
  }
  async function open(html, language) {
    await page.goto(new URL("../editors/minecraft_mod_page/index.html", import.meta.url).href);
    await page.evaluate(({ html, language }) => {
      window.reads = 0;
      addEventListener("message", ({ data: m }) => {
        const reply = (type, rest) => postMessage({ type, requestId: m.requestId, ...rest }, "*");
        if (m.type === "editor:readFile" && m.path) reply("editor:error", { code: "READ_FAILED" });
        if (m.type === "editor:readFile" && !m.path) {
          window.reads++;
          reply("editor:fileContent", { data: html, revision: "r1" });
        }
        if (m.type === "editor:save") {
          window.saved = m.data;
          reply("editor:saved", { revision: "r2" });
        }
        if (m.type === "editor:sendPrompt") reply("editor:sent");
      });
      postMessage({ type: "editor:init", writable: true, language,
        file: { path: "your_mods/sample/.preview/test.modpage.html" } }, "*");
    }, { html, language });
    await page.waitForSelector("#save:enabled");
  }
  async function switchTo(language) {
    await page.evaluate((language) => postMessage({ type: "editor:theme", language }, "*"), language);
    await page.waitForFunction((language) => document.documentElement.lang === language, language);
    assert.equal(await page.evaluate(() => window.reads), 1);
  }
  const input = "stone.png";
  const name = "旧铜砖";
  const art = { input, id: "stone", kind: "block", name, lang: "en-US", note: "Keep this note" };
  const paint = async (texture) => {
    const dir = "reference/pi-lamp/src/main/resources/assets/pi_lamp/textures/block";
    await copyFile(join(root, dir, texture + ".png"), join(modPath, input));
    return readFile(join(cwd, (await render(ctx, art)).path), "utf8");
  };
  await paint("copper");
  const file = await paint("patina");
  const remark = '<script type="application/json" id="pi-page-feedback">{"comments":[{"id":"c1","quote":"旧铜砖","kind":"comment","text":"看起来太新了。"}]}</script>';
  await open(file.replace("</body>", remark + "</body>"), "zh-CN");
  assert.match(await text(".mc-art header"), /设计卡.*16 × 16.*像素/);
  assert.deepEqual(await page.locator("figcaption").allTextContents(), ["上一版", "当前版本", "3 × 3 平铺", "方块示意"]);
  const feedback = page.locator(".mc-art textarea");
  await feedback.fill("给边角加一点绿色。");
  await screenshot("art-zh-CN");
  await switchTo("en-US");
  assert.equal(await text(".mc-art label"), "What would you change?");
  assert.equal(await page.locator("[data-current]").getAttribute("alt"), "Current");
  await screenshot("art-en-US");
  await switchTo("zh-TW");
  assert.match(await text(".mc-art label"), /想修改什麼/);
  assert.match(await text(".mc-art small"), /原始尺寸.*stone.png/);
  assert.equal(await page.locator("[data-current]").getAttribute("alt"), "目前版本");
  assert.equal(await text("h1"), name);
  assert.equal(await page.locator("h1 mark").getAttribute("title"), "看起来太新了。");
  assert.match(await text(".mc-art"), /Keep this note/);
  assert.equal(await feedback.inputValue(), "给边角加一点绿色。");
  await screenshot("art-zh-TW");
  await page.click("#save");
  await page.waitForFunction(() => window.saved?.includes("给边角加一点绿色。"));
  assert.match(await page.evaluate(() => window.saved), /What would you change\?/);
  const item = await render(ctx, { ...art, kind: "item", id: "sample", lang: "zh-TW" });
  const standalone = await readFile(join(cwd, item.path), "utf8");
  assert.match(standalone, /設計卡 · 16 × 16 像素/);
  await open(standalone, "en-US");
  assert.equal(await text(".mc-art section figure:last-child figcaption"), "Inventory preview");
  await open(standalone.replace("設計卡 · 16 × 16 像素", "Handwritten 16 × 16 note"), "zh-CN");
  assert.equal(await text(".mc-art header"), "Handwritten 16 × 16 note");
  for (const [recipe, id] of [["waystation_merchant/build", "shop"], ["structure/waystation/slope", "slope"]]) {
    execFileSync(process.execPath, [join(root, "tools/structure/run-build.mjs"), join(root, "reference", recipe + ".mjs"), "--name", id, "--out-dir", modPath]);
  }
  const site = { terrain: "slope.nbt", input: "shop.nbt", name: "山坡驿站", at: [-4, 64, -4], lang: "zh-CN" };
  const card = (await structureCard(ctx, site)).details.path;
  const html = await readFile(join(cwd, card), "utf8");
  assert.match(html, /重置视角/);
  await open(html, "en-US");
  await page.waitForSelector(".mc-scene[data-ready=true]");
  assert.equal(await text("[data-view=reset]"), "Reset view");
  await screenshot("structure-en-US");
  await page.click("[data-view=night]");
  await page.click("[data-view=turn]");
  await page.click("[data-view=up]");
  await switchTo("zh-TW");
  assert.equal(await text("[data-view=move]"), "移動建築");
  assert.match(await text(".mc-site"), /涉及方塊實體/);
  assert.match(await text(".mc-scene footer"), /拖曳旋轉/);
  assert.equal(await page.locator("[data-view=night]").getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator('[name=siteY]').inputValue(), "65");
  assert.equal(await page.locator('[name=siteRotation]').inputValue(), "90");
  await page.waitForSelector(".mc-scene[data-ready=true]");
  await screenshot("structure-zh-TW");
  await switchTo("zh-CN");
  await page.click("[data-view=down]");
  await page.click("[data-view=night]");
  await page.waitForSelector(".mc-scene[data-ready=true]");
  assert.equal(await page.locator('[name=siteY]').inputValue(), "64");
  await screenshot("structure-zh-CN");
  await open('<p data-text="comment">Player text</p><img src="missing.png">', "en-US");
  await page.getByText("Cannot display image missing.png").waitFor();
  await switchTo("zh-TW");
  assert.match(await text("#page"), /無法顯示圖片 missing.png/);
  assert.equal(await text("#page p"), "Player text");
  assert.deepEqual(errors, []);
  console.log("PASS: live page and card translations keep the draft, original HTML and interactive scene.");
} finally {
  await browser.close();
  await rm(cwd, { recursive: true, force: true });
}
