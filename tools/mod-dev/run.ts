// Run with Node.js 22.19 or later from the workspace root.
import { parseArgs } from "node:util";
import { buildMod, initMod, modDirectory } from "../../.pi/lib/mod-build.ts";

const controller = new AbortController();
for (const event of ["SIGINT", "SIGTERM"])
  process.once(event, () => controller.abort());
const { signal } = controller;
const cwd = process.cwd();
const [action, name, ...args] = process.argv.slice(2);
try {
  if (!name)
    throw Error("INVALID_ARGUMENT: Supply an action and a mod directory name.");
  modDirectory(cwd, name);
  if (action === "init" && args.length <= 2) {
    await initMod(cwd, name, args[0], args[1], signal);
    console.log("PASS: Created the project in your_mods/" + name + "/.");
  } else if (action === "tint-pane" && !args.length) {
    const { tintProject } = await import("./tint-pane.ts");
    tintProject(cwd, name);
    console.log(
      "PASS: Checked the light blue pane in your_mods/" + name + "/.",
    );
  } else if (action === "build") {
    const { values } = parseArgs({
      args,
      options: { offline: { type: "boolean" } },
    });
    const result = await buildMod(cwd, name, values.offline, signal);
    console.log("PASS: Built " + result.jar + "\nSHA-256: " + result.jarSha256);
  } else if (action === "test") {
    const { runTest } = await import("./test.ts");
    await runTest(cwd, name, args, signal);
  } else
    throw Error(
      "INVALID_ARGUMENT: Use init, tint-pane, build or test with the supported arguments.",
    );
} catch (e) {
  const msg = e instanceof Error ? e.message : "Command failed.";
  console.error(
    "FAIL: " +
      msg +
      "\nNEXT: " +
      (/MDK_OR_GRADLE_MISSING|JAVA_21_MISSING/.test(msg)
        ? "Run check_runtime in development mode."
        : "Check the reported issue and retry."),
  );
  process.exitCode = 1;
}
