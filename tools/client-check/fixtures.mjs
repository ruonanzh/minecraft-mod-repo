// Synthetic evidence for the verifier only. No game files or Java installation required.
import { after } from "node:test";
import { join } from "node:path";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { scenario, digest } from "../../.pi/lib/client-check-evidence.ts";

export function fixtureRuns(world) {
  const root = fs.mkdtempSync(join(tmpdir(), "probe-"));
  after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const fail of world ? [false, true] : [false]) {
    const runId = fail ? "test-12345678" : "test-abcd1234",
      folder = join(root, runId);
    const save = (file, value) =>
      fs.writeFileSync(
        join(folder, file),
        typeof value === "string" || Buffer.isBuffer(value)
          ? value
          : JSON.stringify(value),
      );
    const name = "Lamp-" + runId.slice(-8);
    for (const part of ["mods", "logs", "evidence", "saves/" + name])
      fs.mkdirSync(join(folder, part), { recursive: true });
    const data = Buffer.from("example");
    const jar = "example.jar",
      sha256 = digest(data),
      loadedFrom = join(folder, "mods", jar);
    save("mods/" + jar, data);
    const args = world
      ? [
          "--scenario",
          "waystation-lamp",
          "--block",
          "pi_lamp:waystation_lamp",
          "--recipe",
          "pi_lamp:waystation_lamp",
          "--metal",
          "minecraft:copper_ingot",
          "--light",
          "15",
        ]
      : ["--scenario", "title-clock", "--label", "Demo"];
    const input = {
      ...scenario(args),
      runId,
      jar,
      sha256,
      control: fail ? "skip-first-toggle" : "normal",
      minecraft: "1.21.1",
      neoforge: "21.1.268",
      version: "2",
    };
    const status = fail ? "FAIL" : "PASS",
      reason = fail ? "TIMEOUT_02-on" : "";
    const ctx = { runId, sha256, control: input.control, exit: 0 };
    save("scenario.json", input);
    save("verdict.json", { ...ctx, status, reason });
    const png = (file, i) => {
      const b = Buffer.alloc(1200, i);
      Buffer.from("89504e470d0a1a0a", "hex").copy(b);
      b.writeUInt32BE(1000, 16);
      b.writeUInt32BE(570, 20);
      save("evidence/" + file, b);
      return { png: file, pngSha256: digest(b), size: [1000, 570] };
    };
    if (world) {
      save(
        "logs/latest.log",
        "[Lamp check] " +
          runId +
          " " +
          status +
          " frames=8\nAll dimensions are saved\nStopping!",
      );
      save("saves/" + name + "/level.dat", Buffer.alloc(150));
      const frames = [
        "00-empty",
        "01-placed-off",
        "02-on",
        "03-off",
        "04-on",
        "05-off",
        "06-save-on",
        "07-reopened-on",
      ].map((stage, i) => {
        const lit = i === 2 || i === 4 || i >= 6;
        const sample = {
          id: i ? input.block : "minecraft:air",
          lit,
          emission: lit ? 15 : 0,
          source: lit ? 15 : 0,
          adjacent: lit ? 14 : 0,
          sky: 0,
          adjacentSky: 0,
          air: true,
          held: i ? "minecraft:air" : input.block,
        };
        return {
          stage,
          sprites: ["pi_lamp:block/band","pi_lamp:block/copper","pi_lamp:block/patina",lit?"pi_lamp:block/honey":"pi_lamp:block/slate"].sort(),
          view: !i ? "hand" : lit ? "on" : "off",
          ...png(stage + ".png", i),
          ms: i * 3000,
          client: sample,
          server: sample,
          stableReads: 5,
          stableMs: 2700,
          camera: [1, 2, 3, 4, 5],
          lampMean: lit ? 90 : 30,
          roomMean: lit ? 40 : 20,
          magentaPixels: 0,
        };
      });
      ctx.pixels = frames.map((f) => [f.lampMean, f.roomMean, 0]);
      const actions = frames
        .slice(0, 6)
        .map((f, i) => ({
          kind: i ? "right-click" : "place",
          consumed: true,
          result: "SUCCESS",
          block: [8, i ? 81 : 80, 8],
          face: "up",
          held: f.client.held,
          atMs: f.ms + 1,
        }));
      save("report.json", {
        ...input,
        status,
        reason,
        loadedFrom,
        entered: true,
        world: name,
        reopened: name,
        craft: {
          mode:"survival", recipe:input.recipe, rejected:"-", remaining:0, output:input.block+"*1",
          positive:["-", "minecraft:copper_ingot*1", "-", "minecraft:glass*1", "minecraft:torch*1", "minecraft:glass*1", "-", "minecraft:redstone*1", "-"],
          negative:["-", "minecraft:iron_ingot*1", "-", "minecraft:glass*1", "minecraft:torch*1", "minecraft:glass*1", "-", "minecraft:redstone*1", "-"],
        },
        lamp: [8, 81, 8],
        sampleAir: [8, 81, 9],
        recipeId: input.recipe,
        recipeLoaded: true,
        frames,
        actions: fail ? [actions[0], { kind: "skipped" }] : actions,
        lastClient: frames[1].client,
        lastServer: frames[1].server,
      });
    } else {
      save(
        "logs/latest.log",
        "[Pi menu check] " +
          runId +
          " PASS\nStopping!\n" +
          "[Demo] Clock ON\n[Demo] Clock OFF\n".repeat(2),
      );
      const observations = input.steps.map((step, i) => ({
        step,
        pass: true,
        sha256,
        loadedFrom,
        loader: input.neoforge,
        minecraft: input.minecraft,
        modVersion: input.version,
        accepted: ["click-label", "click-clock", "open-mods", "back"].includes(
          step,
        ),
        deltaSeconds: 1,
        screen: step === "mods" ? "ModListScreen" : "TitleScreen",
        matches: 1,
        colorPixels: 9,
        color: step === "label" ? "yellow" : "aqua",
        text: step === "label" ? input.label : "12:34:56",
        ...(["label", "clock", "advance", "still-on", "mods"].includes(step)
          ? png(String(i + 1).padStart(2, "0") + "-" + step + ".png", i)
          : {}),
      }));
      save("report.json", {
        scenario: input.id,
        status,
        runId,
        passed: 16,
        expected: 16,
        observations,
      });
    }
    save("process.json", ctx);
  }
  return root;
}
