import { isDeepStrictEqual } from "node:util";
import { developmentPaths } from "./runtime-java.ts";
import { play } from "./runtime-play.ts";
import { checkGamePaths, PathIssue } from "./game-paths.ts";
import { LauncherGameIssue } from "./launcher-game.ts";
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
        const { gameTestReadinessMissing, prepareGameTest } =
          await import("../../tools/game-test/runtime.ts");
        if (install) await prepareGameTest(cwd, paths, signal);
        missing = await gameTestReadinessMissing(cwd, paths, signal);
      }
      signal?.throwIfAborted();
      if (!isDeepStrictEqual(checkGamePaths(cwd), paths.binding))
        throw new PathIssue("BINDING_CHANGED");
      if (missing.length)
        return report("FAIL", mode, [
          "Missing or invalid: " + missing.join(", "),
          "NEXT: Run install_runtime with mode development and target " +
            (target ?? "gametest") +
            ".",
        ]);
    }
    signal?.throwIfAborted();
    return report("PASS", mode, [
      mode === "play"
        ? "Minecraft 1.21.1, Java 21 and NeoForge 21.1.268 files are ready."
        : "JDK 21, the MDK, Wrapper and Gradle 9.2.1 distribution are ready. " +
          (target === "client"
            ? "ModLens archives passed checks. The client needs a graphical desktop."
            : "GameTest development preparation passed.") +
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
    const launcherGameFile =
      error instanceof LauncherGameIssue
        ? error.file
        : error instanceof PathIssue
          ? error.launcherGameFile
          : undefined;
    if (msg === "VANILLA_REQUIRED" || launcherGameFile)
      return report("FAIL", mode, [
        "Vanilla game files are missing or inconsistent.",
        ...(launcherGameFile
          ? [
              JSON.stringify(launcherGameFile).replace(
                /[^ -~]/g,
                (char) =>
                  "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0"),
              ),
            ]
          : []),
        "NEXT: Ask the player to confirm the launcher root or run Minecraft 1.21.1 in Minecraft Launcher. Then run check_game_paths and check_runtime again.",
      ]);
    if (error instanceof PathIssue)
      return report("FAIL", mode, [
        "Invalid instance binding.",
        "NEXT: Run check_game_paths and resolve the reported issue.",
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
