import fs from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { modDirectory } from "../../.pi/lib/mod-build.ts";
import { parse } from "../../vendor/smol-toml/index.cjs";
import { manifest, readFile } from "../../.pi/lib/mod-artifacts.ts";
import {
  panePath,
  tintPane,
  checkLampAssets,
} from "../../.pi/lib/lamp-assets.ts";

export function tintProject(cwd: string, name: string) {
  const root = join(modDirectory(cwd, name), "src/main/resources");
  const meta = parse(readFile(join(root, manifest)).toString()) as Record<
    string,
    unknown
  >;
  if (
    !Array.isArray(meta.mods) ||
    meta.mods.length !== 1 ||
    meta.mods[0]?.modId !== "pi_lamp"
  )
    throw Error("WRONG_PROJECT");
  const file = join(root, panePath);
  const original = readFile(
    join(
      import.meta.dirname,
      "../../reference/pi-lamp/src/main/resources",
      panePath,
    ),
  );
  const target = tintPane(original);
  const current = readFile(file);
  checkLampAssets(
    { names: [panePath], read: (part) => readFile(join(root, part)) },
    "pi_lamp",
  );
  if (current.equals(target)) return;
  if (!current.equals(original)) throw Error("PANE_EDITED");
  const tmp = file + "." + randomUUID() + ".tmp";
  fs.writeFileSync(tmp, target, { flag: "wx" });
  try {
    if (!readFile(file).equals(original)) throw Error("PANE_EDITED");
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
