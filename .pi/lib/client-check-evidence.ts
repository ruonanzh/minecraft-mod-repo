import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import { verify as world } from "../../tools/client-check/world-check/verify.mjs";
import { verify as menu } from "../../tools/client-check/acceptance/verify.mjs";

export function scenario(args: string[]) {
  const { values: v } = parseArgs({
    args,
    options: {
      scenario: { type: "string" },
      label: { type: "string" },
      block: { type: "string" },
      recipe: { type: "string" },
      light: { type: "string" },
    },
  });
  assert.equal(args.length, Object.keys(v).length * 2, "INVALID_ARGUMENTS");
  if (
    v.scenario === "title-clock" &&
    v.label?.trim() &&
    !/[\r\n]/.test(v.label) &&
    args.length === 4
  )
    return {
      id: v.scenario,
      label: v.label,
      steps: [
        "loaded",
        "label",
        "click-label",
        "clock",
        "advance",
        "open-mods",
        "mods",
        "back",
        "still-on",
        "click-clock",
        "label",
        "click-label",
        "clock",
        "advance",
        "click-clock",
        "label",
      ],
    };
  const id = /^[a-z0-9_.-]+:[a-z0-9_.\/-]+$/;
  if (
    v.scenario === "waystation-lamp" &&
    args.length === 8 &&
    id.test(v.block || "") &&
    id.test(v.recipe || "") &&
    ["10", "15"].includes(v.light || "")
  )
    return {
      id: v.scenario,
      block: v.block,
      recipe: v.recipe,
      light: Number(v.light),
    };
  throw Error("UNVERIFIED_SCENARIO");
}

export function safePath(root: string, ...parts: string[]) {
  let current = path.resolve(root);
  assert(!fs.lstatSync(current).isSymbolicLink(), "UNSAFE_ROOT");
  for (const name of parts) {
    assert(
      /^[\w.-]+$/.test(name) && name !== "." && name !== "..",
      "UNSAFE_NAME",
    );
    current = path.join(current, name);
    assert(
      !fs.lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink(),
      "UNSAFE_PATH",
    );
  }
  return current;
}
export const digest = (b: Buffer) =>
  createHash("sha256").update(b).digest("hex");
export function evaluate(folder: string, sha256: string) {
  const read = (file: string, enc?: BufferEncoding) => {
    const relative = path.relative(folder, file);
    const data = fs.readFileSync(safePath(folder, ...relative.split(path.sep)));
    return enc ? data.toString(enc) : data;
  };
  const json = (file: string) =>
    JSON.parse(String(read(path.join(folder, file + ".json"))));
  const input = json("scenario"),
    context = json("process");
  assert.equal(input.sha256, sha256, "JAR_CHANGED");
  assert.equal(input.id, context.scenario);
  assert.equal(input.minecraft, "1.21.1");
  assert.equal(input.neoforge, "21.1.268");
  assert.equal(input.control, "normal");
  const parsed = scenario(input.args);
  for (const [key, value] of Object.entries(parsed))
    assert.deepEqual(input[key], value);
  assert.equal(
    digest(fs.readFileSync(safePath(folder, "mods", input.jar))),
    sha256,
    "JAR_CHANGED",
  );
  const verify = input.id === "waystation-lamp" ? world : menu;
  return {
    ...verify(folder, input, context, read),
    reportSha256: digest(fs.readFileSync(safePath(folder, "report.json"))),
  };
}

export async function verifiedRun(
  modDir: string,
  jarSha256: string,
): Promise<string> {
  const root = fs.realpathSync(safePath(modDir, ".preview", "client-check"));
  const runs = fs
    .readdirSync(root)
    .filter((s) => /^\d{8}T\d{9}Z-[a-f0-9]{8}$/.test(s))
    .sort()
    .reverse();
  for (const id of runs) {
    const verdictPath = safePath(root, id, "verdict.json");
    if (!fs.existsSync(verdictPath)) continue;
    const verdict = JSON.parse(fs.readFileSync(verdictPath, "utf8"));
    if (verdict.sha256 !== jarSha256) continue;
    assert.equal(verdict.status, "PASS", "UNVERIFIED");
    assert.deepEqual(
      evaluate(path.join(root, id), jarSha256),
      verdict,
      "EVIDENCE_CHANGED",
    );
    return id;
  }
  throw Error("NO_MATCHING_CLIENT_CHECK");
}
