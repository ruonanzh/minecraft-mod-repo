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
      "INVALID_ARGUMENT: Use init, build or test with the supported arguments.",
    );
} catch (e) {
  const msg = e instanceof Error ? e.message : "Command failed.";
  console.error(
    "FAIL: " +
      msg +
      "\nNEXT: " +
      (msg.startsWith("WORLD_OPEN_FAILED")
        ? "Check the current run's client.log for the world loading error."
        : /MDK_OR_GRADLE_MISSING|JAVA_21_MISSING|BUILD_MISSING|PLAY_MISSING|MODLENS_MISSING|INVALID_PLAY/.test(
              msg,
            )
          ? "Run check_runtime without arguments."
          : "Check the reported issue and retry."),
  );
  process.exitCode = 1;
}
