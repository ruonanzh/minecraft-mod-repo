import assert from "node:assert/strict";

// Same player actions in both model editors. Keep a general note separate from the target.
export async function checkReviews(frame, target, text) {
  const at = (selector) => frame.locator(selector);
  await at("#note").fill("整体颜色再暖一点");
  await at("#annotate").click();
  await at("#commentText").fill("修改这里");
  await at("#commentOK").click();
  await at(target).click({ button: "right" });
  await at("#menuNote").click();
  await at("#commentText").fill("暂时不改");
  await at("#commentText").press("Control+Enter");
  assert.equal(await at("#comments article").count(), 2);
  await at("[data-remove-note]").last().click();
  await at("[data-edit-note]").click();
  assert.equal(await at("#commentText").inputValue(), "修改这里");
  await at("#commentText").fill(text);
  await at("#commentOK").click();
  assert.equal(await at("#comments article p").textContent(), text);
  assert.equal(await at("#note").inputValue(), "整体颜色再暖一点");
}

export async function sendReviews(frame, page) {
  const at = (selector) => frame.locator(selector);
  await at("#share").click();
  await at("#share:enabled").waitFor();
  assert.match(await at("#status, #toast").textContent(), /稍后再发送/);
  assert.equal(await at("#comments article").count(), 1);
  assert.equal(await at("#note").inputValue(), "整体颜色再暖一点");
  await at("#share").click();
  await at("[data-target-note]").waitFor({ state: "detached" });
  assert.equal(await at("#note").inputValue(), "");
  const feedback = await page.evaluate(() => window.sentFeedback);
  assert.equal(feedback.length, 2);
  assert.equal(feedback[0], feedback[1]);
  assert.ok(feedback[1].includes("整体颜色再暖一点"));
  assert.ok(!feedback[1].includes("暂时不改"));
  return feedback[1];
}
