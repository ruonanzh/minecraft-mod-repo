// Run with Chrome and the sibling pi-desktop development dependencies.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, stripTypeScriptTypes } from "node:module";

const { chromium } = createRequire(new URL("../../pi-desktop/package.json", import.meta.url))(
  "playwright-core",
);
const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  await page.setContent(read("../editors/minecraft_model/index.html"));
  await page.addScriptTag({
    type: "module",
    content: stripTypeScriptTypes(
      read("./model-editor/icons.ts") +
        "\n" +
        read("./model-editor/static-labels.ts") +
        "\nwindow.translateStatic = translateStatic",
    ),
  });
  const language = (lang) => page.evaluate((lang) => window.translateStatic(lang), lang);
  await language("en-US");
  assert.match(await page.title(), /model/i);
  assert.equal(await page.locator("#add").getAttribute("aria-label"), "Add cube");
  assert.equal(await page.locator("#filter").getAttribute("placeholder"), "Search parts");
  assert.equal(await page.locator("#filter").getAttribute("aria-label"), "Search parts");
  assert.match(await page.locator("#manual").textContent(), /Shift/);
  await page.evaluate(() => {
    document.querySelector("#details").innerHTML = document.querySelector("#emptyPanel").innerHTML;
  });
  assert.doesNotMatch(
    await page.evaluate(() => {
      const attrs = Array.from(document.querySelectorAll("[aria-label], [title], [placeholder]")).flatMap(
        (el) => [el.title, el.ariaLabel, el.placeholder],
      );
      return [document.body.textContent, ...attrs].join("\n");
    }),
    /\p{Script=Han}/u,
  );
  await page.locator("#filter").fill("gear");
  await page.locator("#snap").selectOption("0.25");
  await page.evaluate(() => {
    document.querySelector("#number").textContent = "3";
    document.querySelector("#filename").textContent = "clock.json";
    document.querySelector("#manual").showModal();
  });
  for (const [lang, title, search] of [
    ["zh-TW", "新增方塊", "搜尋部件"],
    ["zh-CN", "添加方块", "搜索部件"],
    ["en-US", "Add cube", "Search parts"],
  ]) {
    await language(lang);
    assert.equal(await page.locator("#add").getAttribute("title"), title);
    assert.equal(await page.locator("#menuAdd").textContent(), title);
    assert.equal(await page.locator("#filter").getAttribute("placeholder"), search);
    assert.equal(await page.locator("#filter").inputValue(), "gear");
    assert.equal(await page.locator("#snap").inputValue(), "0.25");
    assert.equal(await page.locator("#reviewJump svg").count(), 1);
    assert.equal(await page.locator("#number").textContent(), "3");
    assert.equal(await page.locator("#filename").textContent(), "clock.json");
    assert.equal(await page.locator("#manual[open]").count(), 1);
    assert.equal(
      await page.locator("#details").textContent(),
      await page.evaluate(() => document.querySelector("#emptyPanel").content.textContent),
    );
  }
  console.log("PASS: model editor static labels and live language switching");
} finally {
  await browser.close();
}
