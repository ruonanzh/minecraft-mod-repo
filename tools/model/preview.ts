import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { writeFile } from "node:fs/promises";
import { previewLocalModel } from "../../.pi/lib/local-model.ts";

try {
  const {
    positionals: [input],
    values,
  } = parseArgs({
    allowPositionals: true,
    options: {
      view: { type: "string" },
      focus: { type: "string" },
      name: { type: "string" },
      animation: { type: "string" },
      time: { type: "string" },
      frames: { type: "string" },
      out: { type: "string" },
    },
  });
  const project = input
    ?.replaceAll("\\", "/")
    .match(/^(?:\.\/)*your_mods\/([^/]+)\//)?.[1];
  if (!project || project === "." || project === "..")
    throw Error(
      "MODEL_PATH: Use your_mods/<mod>/art/<name>.bbmodel or your_mods/<mod>/src/main/resources/assets/<namespace>/models/<path>.json.",
    );
  const cwd = process.cwd();
  const result = previewLocalModel(cwd, resolve(cwd, "your_mods", project), {
    input,
    ...values,
    time: values.time === undefined ? undefined : Number(values.time),
    frames: values.frames === undefined ? undefined : Number(values.frames),
  });
  if (values.out) {
    if (!values.out.endsWith(".png"))
      throw Error("MODEL_OUTPUT: Supply a .png path.");
    await writeFile(values.out, result.png);
  }
  console.log(
    result.message + (values.out ? "\nPreview PNG: " + values.out : ""),
  );
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
