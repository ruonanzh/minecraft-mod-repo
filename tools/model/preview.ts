import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { writeFile } from "node:fs/promises";
import { previewModel } from "../../.pi/lib/model-preview.ts";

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
      out: { type: "string" },
    },
  });
  const project = input
    ?.replaceAll("\\", "/")
    .match(/^(?:\.\/)*your_mods\/([^/]+)\//)?.[1];
  if (!project || project === "." || project === "..")
    throw Error(
      "MODEL_PATH: Use your_mods/<mod>/src/main/resources/assets/<namespace>/models/<path>.json.",
    );
  const cwd = process.cwd();
  const result = previewModel(cwd, resolve(cwd, "your_mods", project), {
    input,
    ...values,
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
