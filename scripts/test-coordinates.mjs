import assert from "node:assert/strict";
import test from "node:test";
import { checkFrames } from "../tools/client-check/coordinate-check/verify.mjs";

for (const trigger of ["minecraft:paper", "minecraft:feather"]) {
  const actor = "a",
    target = [8, 81, 8];
  const frames = ["other", "stone", "offhand", "spectator", "use"].map(
    (stage, i) => {
      const item =
        i === 0
          ? trigger === "minecraft:paper"
            ? "minecraft:feather"
            : "minecraft:paper"
          : trigger;
      const state = {
        block: i === 1 ? "minecraft:stone" : "minecraft:gold_block",
        main: i === 2 ? "minecraft:air" : item,
        off: i === 2 ? item : "minecraft:air",
        mainCount: i === 2 ? 0 : 3,
        offCount: i === 2 ? 3 : 0,
        spectator: i === 3,
      };
      const hand = i === 2 ? "OFF_HAND" : "MAIN_HAND";
      return {
        stage,
        hand,
        target,
        before: state,
        after: state,
        client: state,
        clientBefore: state,
        events: [{ actor, target, hand, state, accepted: i === 4 }],
        messages:
          i === 4 ? [{ recipient: actor, text: "Station (8, 81, 8)" }] : [],
        waitMs: 1600,
      };
    },
  );
  test(trigger + " requires server and recipient evidence", () => {
    checkFrames(frames, trigger, actor);
    for (const mutate of [
      (f) => f[4].messages.push(f[4].messages[0]),
      (f) => (f[4].messages[0].recipient = "b"),
      (f) => (f[4].messages[0].text = "Station (8, 8, 81)"),
      (f) => (f[4].after = { ...f[4].after, mainCount: 2 }),
      (f) => (f[4].events.length = 0),
      (f) => f[4].events.push(f[4].events[0]),
      (f) => (f[0].messages = f[4].messages),
      (f) => (f[1].events[0].accepted = true),
      (f) => (f[2].hand = "MAIN_HAND"),
      (f) => (f[3].before.spectator = false),
      (f) => f.pop(),
    ]) {
      const data = structuredClone(frames);
      mutate(data);
      assert.throws(() => checkFrames(data, trigger, actor));
    }
  });
}

import { encodePng } from "../.pi/lib/art-png.ts";
import { checkScreenshot } from "../tools/client-check/coordinate-check/verify.mjs";
test("coordinate screenshots require complete decodable PNG data", () => {
  const png = encodePng({
    width: 640,
    height: 480,
    rgba: Buffer.alloc(640 * 480 * 4, 255),
  });
  checkScreenshot(png);
  const fake = Buffer.alloc(1600);
  png.copy(fake, 0, 0, 24);
  assert.throws(() => checkScreenshot(fake));
  assert.throws(() => checkScreenshot(png.subarray(0, -12)));
});
