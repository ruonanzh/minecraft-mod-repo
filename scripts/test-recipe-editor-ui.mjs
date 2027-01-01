// Run with the sibling pi-desktop dev dependencies and Chrome installed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const { chromium } = createRequire(
  new URL("../../pi-desktop/package.json", import.meta.url),
)("playwright-core");
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 820 } });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const lamp = JSON.parse(
    readFileSync(
      new URL(
        "../reference/pi-lamp/src/main/resources/data/pi_lamp/recipe/waystation_lamp.json",
        import.meta.url,
      ),
    ),
  );
  await page.addInitScript((file) => {
    window.saved = [];
    window.disk = file;
    window.version = 1;
    window.writable = true;
    window.send = (type, body = {}) => postMessage({ type, ...body }, "*");
    window.init = () =>
      send("editor:init", {
        writable: window.writable,
        file: { name: "craft.json" },
        theme: "light",
        language: "en",
      });
    addEventListener("message", ({ data: m }) => {
      const requestId = m.requestId;
      if (m.type === "editor:ready") init();
      if (m.type === "editor:readFile")
        send("editor:fileContent", {
          data: JSON.stringify(disk),
          truncated: window.cut,
          encoding: "utf8",
          revision: String(version),
          requestId,
        });
      if (m.type === "editor:save") {
        if (window.saveError)
          return send("editor:error", { ...window.saveError, requestId });
        if (m.baseRevision !== String(version))
          send("editor:error", {
            code: "CONFLICT",
            message: "Stale",
            requestId,
          });
        else {
          saved.push(m);
          window.disk = JSON.parse(m.data);
          send("editor:saved", {
            revision: String(++window.version),
            requestId,
          });
        }
      }
    });
  }, lamp);
  await page.goto(
    new URL("../editors/minecraft_recipe/index.html", import.meta.url).href,
  );
  const input = page.locator("#slots input:not([type=checkbox])");
  const save = async () => {
    await page.click("#save");
    await page.waitForFunction(
      () => document.querySelector("#message").textContent === "Saved",
    );
    return page.evaluate(() => disk);
  };
  await page.waitForSelector("#slots input");
  const language = async (locale) => {
    await page.evaluate(
      (language) => send("editor:theme", { language, theme: "light" }),
      locale,
    );
    await page.waitForFunction(
      (lang) => document.documentElement.lang === lang,
      locale,
    );
  };
  for (const [locale, title] of [
    ["zh-CN", "重新读取"],
    ["zh-TW", "重新讀取"],
    ["en-US", "Reload"],
  ]) {
    await language(locale);
    assert.equal(await page.textContent("#reload"), title);
  }
  await input.nth(3).fill("#c:glass_blocks");
  assert.equal(await input.nth(5).inputValue(), "minecraft:glass");
  await page.fill("#count", "3");
  const first = await save();
  assert.equal(first.result.count, 3);
  assert.deepEqual(first.key[first.pattern[1][0]], { tag: "c:glass_blocks" });
  assert.equal(first.category, lamp.category);
  await language("zh-TW");
  assert.match(await page.textContent("#message"), /已儲存/);
  await language("en-US");
  await page.click("#reload");
  await page.waitForFunction(
    () =>
      document.querySelector("#save").disabled &&
      document.querySelector("#count").value === "3",
  );
  assert.equal(await input.nth(3).inputValue(), "#c:glass_blocks");
  const replace = async (value) => {
    await page.evaluate((v) => {
      window.disk = v;
      window.version++;
      send("editor:fileChanged");
    }, value);
    await page.waitForFunction(
      (v) =>
        document.querySelector("#source").textContent === JSON.stringify(v),
      value,
    );
  };
  await replace(lamp);
  await page.locator("input[type=checkbox]").first().check();
  const shared = input.nth(3);
  await shared.focus();
  await shared.press("ControlOrMeta+a");
  await shared.press("Backspace");
  assert.ok(await page.isDisabled("#save"));
  await language("zh-CN");
  assert.match(await page.textContent("#message"), /物品.*标签/);
  assert.match(await page.textContent("#changes"), /材料/);
  assert.match(await page.textContent("#sourceTitle"), /草稿/);
  await language("zh-TW");
  assert.match(await page.textContent("#message"), /物品.*標籤/);
  await language("en-US");
  assert.ok(await page.locator("input[type=checkbox]").first().isChecked());
  assert.ok(await shared.evaluate((el) => el === document.activeElement));
  await shared.pressSequentially("#minecraft:glass");
  assert.equal(await input.nth(5).inputValue(), "#minecraft:glass");
  const captions = page.locator(".material");
  assert.equal(await captions.nth(5).innerText(), "#glass");
  assert.equal(await captions.nth(1).innerText(), "copper_ingot");
  assert.ok(await shared.evaluate((el) => el === document.activeElement));
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  if (process.env.RECIPE_GRID)
    await page.screenshot({ path: process.env.RECIPE_GRID });
  await shared.fill("#c:glass");
  assert.equal(await captions.nth(5).innerText(), "#c:glass");
  assert.equal(await input.nth(5).inputValue(), "#c:glass");
  assert.deepEqual((await save()).pattern, lamp.pattern);
  await page.getByRole("button", { name: "Clear all G" }).click();
  assert.equal(await input.nth(3).inputValue(), "");
  assert.equal(await input.nth(5).inputValue(), "");
  await page.evaluate(() => {
    send("editor:fileChanged");
    window.version++;
  });
  await page.waitForSelector("#conflict");
  await page.click("#discard");
  await page.waitForSelector("#conflict", { state: "hidden" });
  const loose = {
    type: "minecraft:crafting_shapeless",
    ingredients: [{ tag: "x:a" }, { tag: "x:a" }],
    result: { id: "x:b", components: { "x:custom": "test" } },
  };
  await replace(loose);
  await language("zh-TW");
  assert.doesNotMatch(await page.textContent("#help"), /有序/);
  await page.locator("#slots button").last().click();
  await page.locator("#slots button").last().click();
  assert.match(await page.textContent("#message"), /1.*9.*材料/);
  assert.ok(await page.isDisabled("#save"));
  await page.click("#actions button");
  assert.match(await page.textContent("#message"), /物品.*標籤/);
  await input.first().fill("#x:a");
  await page.click("#actions button");
  await input.last().fill("#x:a");
  await page.fill("#count", "100");
  assert.match(await page.textContent("#message"), /數量.*99/);
  await language("zh-CN");
  assert.match(await page.textContent("#message"), /数量.*99/);
  assert.equal(await page.inputValue("#count"), "100");
  await page.fill("#count", "1");
  await language("en-US");
  await input.first().fill("x:item");
  await page.fill("#result", "x:other");
  for (const [code, message] of [
    ["SAVE_FAILED", /保存失败/],
    ["WRITE_DENIED", /权限/],
    ["TOO_LARGE", /大小限制/],
  ]) {
    await page.evaluate((code) => {
      window.saveError = { code, message: "Host write failed" };
    }, code);
    await page.click("#save");
    await page.waitForFunction(() => !document.querySelector("#save").disabled);
    await language("zh-CN");
    assert.match(await page.textContent("#message"), message);
    assert.equal(await page.inputValue("#result"), "x:other");
  }
  await page.evaluate(() => delete window.saveError);
  await language("en-US");
  const second = await save();
  assert.deepEqual(second.ingredients, [{ item: "x:item" }, { tag: "x:a" }]);
  assert.deepEqual(second.result, { ...loose.result, id: "x:other" });
  for (const notify of [true, false]) {
    await page.fill("#count", "7");
    await page.evaluate((notify) => {
      window.version++;
      disk.result.count = (disk.result.count ?? 1) + 1;
      if (notify) send("editor:fileChanged");
    }, notify);
    if (!notify) await page.click("#save");
    await page.waitForSelector("#conflict");
    assert.equal(await page.inputValue("#count"), "7");
    assert.ok(await page.isDisabled("#save"));
    assert.match(await page.textContent("#diff"), /result.count/);
    await language("zh-TW");
    assert.match(await page.textContent("#message"), /草稿/);
    assert.match(await page.textContent("#diff"), /差異/);
    assert.equal(await page.inputValue("#count"), "7");
    await language("en-US");
    assert.equal(
      JSON.parse(await page.textContent("#disk")).result.count,
      notify ? 2 : 3,
    );
    if (process.env.RECIPE_SCREENSHOT)
      await page.screenshot({
        path: process.env.RECIPE_SCREENSHOT,
        fullPage: true,
      });
    await page.click("#discard");
    await page.waitForSelector("#conflict", { state: "hidden" });
  }
  await replace({ type: "other:custom" });
  assert.ok(await page.isDisabled("#save"));
  assert.match(await page.textContent("#message"), /Unsupported/);
  await language("zh-CN");
  assert.match(
    await page.textContent("#message"),
    /只读.*不支持.*other:custom/,
  );
  await replace({});
  assert.doesNotMatch(await page.textContent("#message"), /undefined/);
  await language("en-US");
  await page.evaluate(() => {
    window.cut = true;
  });
  await replace(lamp);
  assert.match(await page.textContent("#message"), /Incomplete/);
  await language("zh-TW");
  assert.match(await page.textContent("#message"), /唯讀.*UTF-8/);
  assert.ok(await page.isDisabled("#save"));
  await page.evaluate(() => {
    window.cut = false;
    window.writable = false;
    init();
  });
  await replace(loose);
  assert.ok(await page.isDisabled("#count"));
  await language("zh-TW");
  assert.match(await page.textContent("#message"), /唯讀/);
  await language("en-US");
  assert.match(await page.textContent("#message"), /Read only/);
  assert.equal(await page.evaluate(() => saved.length), 3);
  assert.deepEqual(errors, []);
  console.log(
    "Chromium: shaped split/all, reload, shapeless, external + stale revisions, unsupported and read-only passed",
  );
} finally {
  await browser.close();
}
