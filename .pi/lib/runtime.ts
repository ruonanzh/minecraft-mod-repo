import { developmentPaths } from "./runtime-java.ts";
import { play } from "./runtime-play.ts";
import { PathIssue } from "./game-paths.ts";
export { developmentPaths };
type Mode = "play" | "development";

function report(status: "PASS" | "FAIL", mode: Mode, lines: string[]) {
  return {
    content: [
      { type: "text" as const, text: status + ": " + lines.join("\n") },
    ],
    details: { ok: status === "PASS", mode },
  };
}

let installing = false;
export async function runRuntime(
  cwd: string,
  install: boolean,
  mode: Mode = "play",
  signal?: AbortSignal,
  target?: "gametest" | "client",
) {
  if (!["play", "development"].includes(mode))
    throw Error("INVALID_MODE: Use play or development.");
  if (
    target !== undefined &&
    (mode !== "development" || !["gametest", "client"].includes(target))
  )
    throw Error(
      "INVALID_TARGET: Use gametest or client with development mode.",
    );
  if (install && installing)
    throw Error("RUNTIME_BUSY: Wait for the current installation.");
  if (install) installing = true;
  try {
    signal?.throwIfAborted();
    if (mode === "play") await play(cwd, install, signal);
    else {
      const paths = await developmentPaths(cwd, signal, install);
      const client = target === "client";
      let missing: string[];
      if (client) {
        const { modLensMissing, prepareModLens } = await import("./modlens.ts");
        if (install) await prepareModLens(paths.buildRoot, signal);
        missing = modLensMissing(paths.buildRoot);
      } else {
        const { gameTestMissing, prepareGameTest } =
          await import("../../tools/game-test/runtime.ts");
        if (install) await prepareGameTest(paths, signal);
        missing = gameTestMissing(paths.gradleHome);
      }
      if (missing.length)
        return report("FAIL", mode, [
          "Missing or invalid: " + missing.join(", "),
          "NEXT: Run install_runtime with mode development and target " +
            (target ?? "gametest") +
            ".",
        ]);
    }
    return report("PASS", mode, [
      mode === "play"
        ? "Minecraft 1.21.1, Java 21 and NeoForge 21.1.268 files are ready."
        : "JDK 21, the MDK, Wrapper and Gradle 9.2.1 distribution are ready. " +
          (target === "client"
            ? "ModLens archives passed checks. The client needs a graphical desktop."
            : "GameTest loader and Netty files passed checks.") +
          " Gradle may download other dependencies.",
    ]);
  } catch (error) {
    signal?.throwIfAborted();
    const msg = error instanceof Error ? error.message : "";
    const missing = [
      "JAVA_21_MISSING",
      "PLAY_MISSING",
      "MDK_OR_GRADLE_MISSING",
    ];
    if (missing.includes(msg))
      return report("FAIL", mode, [
        msg,
        "NEXT: For requested setup, run install_runtime with mode " +
          mode +
          (target ? " and target " + target : "") +
          ".",
      ]);
    if (error instanceof PathIssue)
      return report("FAIL", mode, [
        "Invalid instance binding.",
        "NEXT: Run check_game_paths and resolve the reported issue.",
      ]);
    if (msg === "VANILLA_REQUIRED")
      return report("FAIL", mode, [
        "Vanilla game files are missing or inconsistent.",
        "NEXT: Run Minecraft 1.21.1 once in the official launcher and check again.",
      ]);
    if (msg === "LAUNCHER_BUSY")
      return report("FAIL", mode, [
        "Minecraft or the launcher may be running.",
        "NEXT: Close Minecraft and the launcher, then retry.",
      ]);
    if (
      [
        "REDIRECTED_RUNTIME_PATH",
        "VERSION_CONFLICT",
        "EXISTING_FILE_CONFLICT",
        "PROFILE_CHANGED",
        "UNVERIFIED_RUNTIME",
      ].includes(msg)
    )
      return report("FAIL", mode, [
        msg,
        "NEXT: Review the existing launcher files with the player before retrying.",
      ]);
    const code = /^[A-Z][A-Z_0-9]+$/.test(msg)
      ? msg
      : (error as NodeJS.ErrnoException)?.code;
    throw Error(
      "RUNTIME_ERROR: " +
        (code || "Verification failed") +
        ". Check local files, disk space and network access, then retry.",
      { cause: error },
    );
  } finally {
    if (install) installing = false;
  }
}
