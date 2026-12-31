import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  copyFile,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { render } from "../tools/art-card/render.ts";
const { chromium } = createRequire(
  new URL("../../pi-desktop/package.json", import.meta.url),
)("playwright-core");
const browser = await chromium.launch({ channel: "chrome" });
const cwd = await mkdtemp(join(tmpdir(), "mc-art-ui-"));
try {
  const modPath = join(cwd, "your_mods/example");
  await mkdir(modPath, { recursive: true });
  const ctx = {
    cwd,
    sessionManager: {
      getHeader: () => ({}),
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath } },
      ],
    },
  };
  const input = "your_mods/example/stone.png";
  const card = {
    input,
    kind: "block",
    id: "stone",
    name: "Copper",
    lang: "en",
  };
  const texture = (name) =>
    copyFile(
      new URL(
        "../reference/pi-lamp/src/main/resources/assets/pi_lamp/textures/block/" +
          name +
          ".png",
        import.meta.url,
      ),
      join(cwd, input),
    );
  await texture("copper");
  const path = join(cwd, (await render(ctx, card)).path);
  const page = await browser.newPage({ viewport: { width: 360, height: 820 } });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(
    (file) => {
      window.disk = file;
      addEventListener("message", ({ data: m }) => {
        if (m.type === "editor:readFile" && !m.path)
          postMessage(
            {
              type: "editor:fileContent",
              requestId: m.requestId,
              data: window.disk,
              revision: "r1",
            },
            "*",
          );
        if (m.type === "editor:save") {
          window.disk = m.data;
          postMessage(
            { type: "editor:saved", requestId: m.requestId, revision: "r2" },
            "*",
          );
        }
      });
    },
    await readFile(path, "utf8"),
  );
  const editor = new URL(
    "../editors/minecraft_mod_page/index.html",
    import.meta.url,
  );
  await page.goto(editor.href);
  const png = (await readFile(join(cwd, input))).toString("base64");
  await page.evaluate((data) => {
    window.paths = [];
    window.disk = `<img src="machine.png"><img src="./machine.png">
      <img src="test-runs/run/client/evidence/view.png">
      <img src="your_mods/other/private.png"><img src="missing.png">
      <img src="../src/main/resources/assets/example/textures/item/candy.png">
      <textarea name="comment"></textarea>`;
    addEventListener("message", (event) => {
      const m = event.data;
      if (m.type !== "editor:readFile" || !m.path) return;
      window.paths.push(m.path);
      postMessage(m.path === ".preview/missing.png"
        ? { type: "editor:error", requestId: m.requestId, code: "READ_FAILED" }
        : { type: "editor:fileContent", requestId: m.requestId, encoding: "base64", data }, "*");
    });
    postMessage({ type: "editor:init", writable: true, language: "en",
      file: { path: "your_mods/example/.preview/result.modpage.html" } }, "*");
  }, png);
  await page.locator('#page textarea').fill("Keep the preview");
  await page.waitForFunction(() => document.querySelectorAll('#page img[src^="data:"]').length === 4);
  const sizes = await page.locator("#page img").evaluateAll(async (images) => {
    await Promise.all(images.map(i => i.decode()));
    return images.map(i => i.naturalWidth);
  });
  assert.deepEqual(sizes, [16, 16, 16, 16]);
  assert.deepEqual(await page.evaluate(() => window.paths), [
    ".preview/machine.png", ".preview/test-runs/run/client/evidence/view.png",
    ".preview/missing.png", "src/main/resources/assets/example/textures/item/candy.png",
  ]);
  assert.match(await page.locator("#page").innerText(), /missing\.png/);
  await page.click("#save");
  await page.waitForFunction(() => window.disk.includes("Keep the preview"));
  const original = await page.evaluate(() => window.disk);
  assert.match(original, /src="machine\.png"/);
  assert.doesNotMatch(original, /data:image/);
  async function open(file) {
    await page.goto(editor.href);
    await page.evaluate((data) => {
      if (data) window.disk = data;
      postMessage(
        {
          type: "editor:init",
          writable: true,
          file: { path: "art-stone.modpage.html" },
          language: "en",
          theme: "dark",
        },
        "*",
      );
    }, file);
    await page.waitForSelector(".mc-art textarea");
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll(".mc-art img")).every(
        (i) => i.naturalWidth > 0,
      ),
    );
    assert(
      await page.evaluate(
        () =>
          document.querySelector(".mc-art").scrollWidth <=
          document.querySelector(".mc-art").clientWidth,
      ),
    );
  }
  await open();
  const field = page.locator(".mc-art textarea");
  await field.fill("More green");
  await page.click("#save");
  await page.waitForFunction(() => window.disk.includes("More green"));
  const saved = await page.evaluate(() => window.disk);
  await open(saved);
  assert.equal(await field.inputValue(), "More green");
  await writeFile(path, saved);
  await texture("patina");
  await assert.rejects(render(ctx, card), /FEEDBACK/);
  await render(ctx, { ...card, consumeFeedback: true });
  await page.setViewportSize({ width: 1100, height: 840 });
  await open(await readFile(path, "utf8"));
  assert.equal(await field.inputValue(), "");
  assert.equal(await page.locator("[data-previous]").count(), 1);
  const skin = { ...card, kind: "entity", id: "skin" };
  const skinPath = join(cwd, (await render(ctx, skin)).path);
  await open(await readFile(skinPath, "utf8"));
  await field.fill("Keep the stripes");
  assert.equal(await page.locator(".mc-art figure").count(), 1);
  await page.click("#save");
  await page.waitForFunction(() => window.disk.includes("Keep the stripes"));
  await writeFile(skinPath, await page.evaluate(() => window.disk));
  await texture("copper");
  await assert.rejects(render(ctx, skin), /FEEDBACK/);
  await render(ctx, { ...skin, consumeFeedback: true });
  await open(await readFile(skinPath, "utf8"));
  assert.equal(await field.inputValue(), "");
  assert.equal(await page.locator(".mc-art figure").count(), 2);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: card images, narrow layout, feedback save and reopen, updated card and previous version.",
  );
} finally {
  await browser.close();
  await rm(cwd, { recursive: true, force: true });
}
