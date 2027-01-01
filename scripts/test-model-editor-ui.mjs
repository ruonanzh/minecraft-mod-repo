// Chrome, with the sibling pi-desktop development dependencies.
import assert from "node:assert/strict";
import { checkReviews, sendReviews } from "./model-editor/check-reviews.mjs";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const { chromium } = createRequire(new URL("../../pi-desktop/package.json", import.meta.url))(
  "playwright-core",
);
const source = new URL("../editors/minecraft_model/", import.meta.url);
const png = readFileSync(
  new URL(
    "../reference/pi-lamp/src/main/resources/assets/pi_lamp/textures/block/copper.png",
    import.meta.url,
  ),
  "base64",
);
const base = {
  elements: [
    {
      name: "Table",
      from: [2, 4, 3],
      to: [14, 7, 13],
      faces: {
        north: { uv: [0, 0, 12, 3], texture: "#side", neoforge_data: { block_light: 8 } },
        east: { texture: "#side" },
      },
    },
  ],
};
const file = {
  parent: "woods:block/table",
  textures: { side: "woods:block/copper", long_texture_name: "#side" },
  custom: { flag: true },
};
const filePath = "your_mods/woods/src/main/resources/assets/woods/models/item/desk.json";
const browser = await chromium.launch({ channel: "chrome", args: ["--disable-webgl"] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 } }),
    errors = [];
  page.setDefaultTimeout(3800);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (r) => {
    const name = new URL(r.request().url()).pathname.slice(1);
    if (name === "host")
      return r.fulfill({
        contentType: "text/html",
        body: '<iframe style="width:100%;height:98vh" sandbox="allow-scripts" src="index.html"></iframe>',
      });
    if (!["index.html", "app.js", "style.css"].includes(name)) return r.abort();
    return r.fulfill({ path: fileURLToPath(new URL(name, source)) });
  });
  await page.goto("https://model.invalid/host");
  await page.evaluate(
    ({ file, base, png, filePath }) => {
      window.disk = file;
      window.version = 1;
      window.saveCount = 0;
      window.sentFeedback = [];
      const iframe = document.querySelector("iframe");
      window.send = (type, payload = {}) =>
        iframe.contentWindow.postMessage({ type, ...payload }, "*");
      window.init = () => send("editor:init", { file: { path: filePath }, writable: true });
      addEventListener("message", ({ data: m }) => {
        const { path, requestId } = m;
        if (m.type === "editor:readFile") {
          const d = !path
            ? disk
            : path === "src/main/resources/assets/woods/models/block/table.json"
              ? base
              : path === "src/main/resources/assets/woods/textures/block/copper.png"
                ? png
                : null;
          if (!d) return send("editor:error", { requestId, code: "MISSING" });
          send("editor:fileContent", {
            requestId,
            revision: String(version),
            encoding: d === png ? "base64" : "utf8",
            data: d === png ? d : JSON.stringify(d),
          });
        } else if (m.type === "editor:save") {
          if (m.baseRevision !== String(version))
            return send("editor:error", { requestId, code: "CONFLICT" });
          window.disk = JSON.parse(m.data);
          window.saveCount++;
          send("editor:saved", { revision: String(++version), requestId });
        } else if (m.type === "editor:sendPrompt") {
          sentFeedback.push(m.text);
          if (sentFeedback.length === 1) send("editor:error", { requestId, code: "AGENT_BUSY" });
          else send("editor:sent", { requestId });
        }
      });
      init();
    },
    { file, base, png, filePath },
  );
  const frame = page.frameLocator("iframe");
  await frame.locator('body[data-ready="1"][data-textures="1"]').waitFor();
  await page.evaluate(() => {
    window.disk = {
      parent: "minecraft:item/generated",
      textures: { layer0: "woods:block/copper" },
    };
    version++;
    send("editor:fileChanged");
  });
  await frame.locator("#flatItem pre").filter({ hasText: "woods:block/copper" }).waitFor();
  assert.equal(
    await frame.locator("#flatItem img").evaluate(async (img) => {
      await img.decode();
      return img.naturalWidth;
    }),
    16,
  );
  assert.equal(await frame.locator("#save").isDisabled(), true);
  assert.equal(await frame.locator("main").isVisible(), false);
  await page.evaluate((original) => {
    window.disk = original;
    version++;
    send("editor:fileChanged");
  }, file);
  await frame.locator("main").waitFor();
  assert.equal(await frame.locator("#flatItem").isVisible(), false);
  assert.equal(await page.evaluate(() => window.saveCount), 0);
  const click = (sel) => frame.locator(sel).click();
  const value = async (n) => {
    const field = frame.locator("#size0");
    await field.fill(String(n));
    await field.press("Enter");
  };
  await frame.locator('body[data-ready="1"][data-textures="1"]').waitFor();
  await click('[data-part="0"]');
  await value(13);
  const language = async (language) => {
    await page.evaluate((language) => send("editor:theme", { language }), language);
    await frame.locator(`html[lang="${language}"]`).waitFor({ timeout: 2500 });
  };
  await language("en-US");
  assert.equal(await frame.locator("#state").textContent(), "Unsaved");
  assert.equal(await frame.locator("#size0").inputValue(), "13");
  assert.equal(await frame.locator("#propertyTitle").textContent(), "Part properties");
  const swatch = frame.locator('[data-mat="long_texture_name"]');
  assert.ok(await swatch.evaluate((b) => b.scrollWidth <= b.clientWidth));
  assert.match(await swatch.getAttribute("title"), /long_texture_name/);
  await click("#help");
  assert.doesNotMatch(await frame.locator("body").innerText(), /\p{Script=Han}/u);
  await click("#closeHelp");
  await language("zh-TW");
  assert.equal(await frame.locator("#state").textContent(), "尚未儲存");
  assert.equal(await frame.locator("#propertyTitle").textContent(), "部件屬性");
  await language("zh-CN");
  await click("#undo");
  assert.equal(await frame.locator("#size0").inputValue(), "12");
  await click("#redo");
  await click("#save");
  await page.waitForFunction(() => window.saveCount === 1);
  const expected = structuredClone({ ...file, ...base });
  expected.elements[0].to[0] = 15;
  expected.elements[0].faces.north.uv[2] = 13;
  assert.deepEqual(await page.evaluate(() => window.disk), expected);
  await click("#one");
  assert.match(await frame.locator("#annotate").textContent(), /当前批注：Table 的北面/);
  assert.equal(await frame.locator("#annotate svg").count(), 1);
  await click("#target");
  assert.equal(await frame.locator("#commentTarget").textContent(), "Table 的北面");
  await frame.locator("#commentText").fill("Keep this");
  await language("en-US");
  assert.match(await frame.locator("#commentTarget").textContent(), /Table.*North/i);
  assert.equal(await frame.locator("#commentOK").textContent(), "Add note");
  await language("zh-TW");
  assert.equal(await frame.locator("#commentOK").textContent(), "新增註解");
  assert.equal(await frame.locator("#commentText").inputValue(), "Keep this");
  await language("zh-CN");
  await click("#commentCancel");
  await click("#more");
  const scale = frame.locator("#scale");
  await scale.filter({ hasText: "110%" }).waitFor();
  await checkReviews(frame, '[data-part="0"]', "Use brass here");
  await click("#home");
  await scale.filter({ hasText: "100%" }).waitFor();
  await click("[data-target-note]");
  assert.equal(await frame.locator("body").getAttribute("data-face"), "north");
  await scale.filter({ hasText: "110%" }).waitFor();
  const feedback = await sendReviews(frame, page);
  assert.ok(feedback.includes(filePath));
  assert.match(feedback, /north/);
  assert.match(feedback, /Use brass here/);
  await page.evaluate(() => {
    window.disk.elements[0].name = "Revised";
    version++;
    send("editor:fileChanged");
  });
  await frame.locator("[data-part]").filter({ hasText: "Revised" }).waitFor();
  await click('[data-part="0"]');
  await value(11);
  await page.evaluate(() => {
    version++;
    send("editor:fileChanged");
  });
  await frame.locator("#warn").filter({ hasText: "原文件已变动" }).waitFor();
  await language("en-US");
  assert.match(await frame.locator("#warn").textContent(), /file has changed/i);
  assert.ok(await frame.locator("#save").isDisabled());
  assert.equal(await frame.locator("#size0").inputValue(), "11");
  assert.deepEqual(errors, []);
  console.log(
    "PASS sandbox model editor, local parent and PNG, resize, undo, save, feedback, refresh and conflict",
  );
} finally {
  await browser.close();
}
