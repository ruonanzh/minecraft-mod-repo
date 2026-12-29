import test from "node:test";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  rm,
  readdir,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { importTestExtension } from "./extension-test-stubs.mjs";
import { decodePng } from "../.pi/lib/png.ts";
import { Structure } from "../vendor/structure/lodestone.mjs";

// A red wool block with a gold block on top, in a 3 x 2 x 3 structure.
const nbt = Buffer.from(
  "H4sIAAAAAAAAA2WNTwvCMAzFX+3UdR4E8dPs7Nmj11G3KMWuHU1A8NO7VYqggZA/75e8BjCo2L1IAyi5WqrBdrKeRKhZVjWqsx0Jh9EF6pO9SZto6J4xehTt+NXu0Q/d1cf+MRtscsP5j4GeIhcnhU8ojTWLFcrTP6N+GDUzNQVx4ojzjcbuZMVeKLGLAdgz3mT/IbrdAAAA",
  "base64",
);
async function fixture(t) {
  const cwd = await mkdtemp(join(tmpdir(), "structure tools "));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const modPath = join(cwd, "your_mods/isle");
  await mkdir(modPath, { recursive: true });
  await writeFile(join(modPath, "red brick.nbt"), nbt);
  const ctx = {
    cwd,
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath } },
      ],
    },
  };
  const all = {};
  for (const name of ["preview-structure", "render-structure-card"]) {
    (await importTestExtension("../.pi/extensions/" + name + ".ts")).default({
      registerTool(tool) {
        all[tool.name] = (params = {}) =>
          tool.execute(
            "test",
            { input: "red brick.nbt", ...params },
            undefined,
            undefined,
            ctx,
          );
      },
    });
  }
  return {
    cwd,
    modPath,
    preview: all.preview_structure,
    card: all.render_structure_card,
  };
}
test("real preview returns pixels in both contexts, saves only on request and honors the camera and night lighting", async (t) => {
  const { preview, modPath } = await fixture(t);
  const a = await preview();
  assert.match(a.content[0].text, /^PASS/);
  assert.doesNotMatch(a.content[0].text, /localhost|127\.0\.0\.1|https?:/);
  assert.deepEqual(a.content[1], a.structuredContent.image);
  assert.equal(a.content[1].mimeType, "image/png");
  const { width, height, rgba } = decodePng(
    Buffer.from(a.content[1].data, "base64"),
  );
  assert(width >= 768 && height >= 512);
  assert(
    rgba[2] > 100 && rgba[2] > rgba[0],
    "first daylight render has a blue sky",
  );
  let red = 0,
    gold = 0,
    top = height,
    bottom = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i] > rgba[i + 2] * 1.3) {
      const y = Math.floor(i / 4 / width);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    if (rgba[i] > rgba[i + 1] * 1.8 && rgba[i] > rgba[i + 2] * 1.8) red++;
    if (rgba[i] > 100 && rgba[i + 1] > 100 && rgba[i + 1] > rgba[i + 2] * 1.5)
      gold++;
  }
  assert(red > 500 && gold > 500, JSON.stringify({ red, gold }));
  assert(
    bottom - top > height * 0.72 && top > 0 && bottom < height - 1,
    "frame the blocks without empty margins or clipping",
  );
  assert.deepEqual(await readdir(modPath), ["red brick.nbt"]);
  const b = await preview({
    input: "your_mods/isle/red brick.nbt",
    out: ".preview/detail.png",
    camera: [2, 2, 5],
    target: [1, 1, 1],
    lighting: "night",
  });
  assert.notEqual(b.content[1].data, a.content[1].data);
  const sky = decodePng(Buffer.from(b.content[1].data, "base64")).rgba;
  assert(sky[2] > sky[0] && sky[2] < rgba[2], "night sky has a darker blue");
  assert.equal(
    (await readFile(join(modPath, ".preview/detail.png"))).toString("base64"),
    b.content[1].data,
  );
  assert.match(b.content[0].text, /your_mods\/isle\/\.preview\/detail.png/);
});
test("ordinary grass is visible without an explicit snowy state and preview leaves NBT untouched", async (t) => {
  const { preview, modPath } = await fixture(t);
  const field = new Structure([5, 1, 5]);
  for (let x = 0; x < 5; x++)
    for (let z = 0; z < 5; z++)
      field.addBlock([x, 0, z], "minecraft:grass_block");
  const src = join(modPath, "grass.nbt");
  const original = Buffer.from(field.writeNbt({ dataVersion: 3955 }));
  await writeFile(src, original);
  const result = await preview({ input: "grass.nbt" });
  const { rgba } = decodePng(Buffer.from(result.content[1].data, "base64"));
  let green = 0;
  for (let i = 0; i < rgba.length; i += 4)
    if (rgba[i + 1] > rgba[i] && rgba[i + 1] > rgba[i + 2] * 1.3) green++;
  assert(green > 5000, "grass surface should cover the center of the preview");
  assert.deepEqual(await readFile(src), original);
});
test("interactive card returns both links, escapes titles and updates the same page without losing feedback", async (t) => {
  const { card, cwd } = await fixture(t);
  const p = { name: "House <script>1</script>" };
  const r = await card(p);
  assert.match(r.content[0].text, /^PASS/);
  assert.match(r.content[0].text, /your_mods\/isle\/red%20brick.nbt/);
  assert.match(r.content[0].text, /href="structure-.*\.modpage\.html"/);
  const f = join(cwd, r.details.path);
  const page = await readFile(f, "utf8");
  assert.match(page, /data-mc-structure/);
  assert.doesNotMatch(page, /<script>1|localhost|127\.0\.0\.1/);
  const feedback =
    '<script type="application/json" id="pi-page-feedback">{"comments":[{"text":"more"}]}</script>';
  await writeFile(f, page.replace("</body>", feedback + "</body>"));
  assert.equal((await card({ name: "New name" })).details.path, r.details.path);
  assert((await readFile(f, "utf8")).includes(feedback));
});
test("offline Mod Page renders an interactive card and keeps untrusted scripts disabled", async (t) => {
  const { card, cwd, modPath } = await fixture(t);
  const pier = new Structure([128, 1, 96]);
  for (let x = 0; x < 128; x++)
    for (let z = 0; z < 96; z++)
      pier.addBlock([x, 0, z], "minecraft:oak_planks");
  await writeFile(join(modPath, "pier.nbt"), pier.writeNbt({ dataVersion: 3955 }));
  const r = await card({ input: "pier.nbt", name: "Pier", lang: "en-US" });
  const html = await readFile(join(cwd, r.details.path), "utf8");
  const { chromium } = createRequire(
    new URL("../../pi-desktop/package.json", import.meta.url),
  )("playwright-core");
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(6500);
  await page.context().setOffline(true);
  await page.goto(
    new URL("../editors/minecraft_mod_page/index.html", import.meta.url).href,
  );
  await page.evaluate(
    ({ html, path }) => {
      // An embedded editor may have no idle time while it opens a large card.
      window.requestIdleCallback = () => 1;
      addEventListener("message", ({ data: m }) => {
        if (m.type === "editor:readFile")
          postMessage(
            {
              type: "editor:fileContent",
              requestId: m.requestId,
              data: html + "<script>window.unsafe=true</script>",
              revision: "r1",
            },
            "*",
          );
      });
      postMessage({ type: "editor:init", writable: true, file: { path } }, "*");
    },
    { html, path: r.details.path },
  );
  const canvas = page.locator("[data-ready=true] canvas");
  const shot = () => canvas.screenshot();
  const first = await shot();
  assert.equal(await page.evaluate(() => window.unsafe), undefined);
  await canvas.hover();
  await page.mouse.wheel(0, -200);
  await page.waitForTimeout(220);
  assert.notDeepEqual(await shot(), first);
  await page.locator("[data-view=reset]").click();
  await page.waitForTimeout(220);
  assert.deepEqual(await shot(), first);
  const night = page.locator("[data-view=night]");
  await night.click();
  await page.waitForTimeout(220);
  assert.notDeepEqual(await shot(), first);
  await night.click();
  assert.equal(await night.getAttribute("aria-pressed"), "false");
});
test("both tools reject escapes and unreadable structure files before starting a browser", async (t) => {
  const { card, preview, modPath } = await fixture(t);
  await writeFile(join(modPath, "bad.nbt"), "bad data");
  for (const use of [card, preview]) {
    for (const input of [
      "../other/v.nbt",
      "your_mods/else/v.nbt",
      "missing.nbt",
      "bad.nbt",
    ])
      await assert.rejects(
        use({ input, name: "Test" }),
        /STRUCTURE_(PATH|FILE|NBT)/,
      );
  }
  await assert.rejects(preview({ out: "../outside.png" }), /STRUCTURE_PATH/);
  await assert.rejects(preview({ out: "red brick.nbt" }), /STRUCTURE_PATH/);
});
