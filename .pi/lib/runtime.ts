import { developmentPaths, developmentPrerequisites } from "./runtime-java.ts";
import { play } from "./runtime-play.ts";
import {
  assertGameBinding,
  launcherRepairNext,
  PathIssue,
} from "./game-paths.ts";
import { RuntimeIssue, runtimeFileIssue } from "./runtime-diagnostics.ts";
import { readRuntimeTargets } from "./runtime-pins.ts";
import { RuntimeReport, type LocalSource } from "./runtime-report.ts";

export { developmentPaths };
type Mode = "play" | "development";

const locations: Record<LocalSource, string> = {
  launcher: "Minecraft Launcher",
  system: "system",
  environment: "JAVA_HOME",
  bootstrap: "MINECRAFT_BOOTSTRAP",
  cache: "local cache",
  play: "play cache",
  neoform: "NeoForm cache",
  local: "verified local files",
};

function installationLines(receipt?: RuntimeReport, failed?: string) {
  if (!receipt || (!receipt.records.size && !receipt.created.length)) return [];
  const reused: string[] = [];
  const downloaded: string[] = [];
  const unknown: string[] = [];
  for (const { name, source, count } of receipt.records.values()) {
    const label = count === undefined ? name : count + " " + name;
    if (source === "download") downloaded.push(label);
    else if (source === "unknown") unknown.push(label);
    else reused.push(label + " (" + locations[source] + ")");
  }
  if (!failed && !downloaded.length && !unknown.length) downloaded.push("None");
  const section = (title: string, items: string[]) =>
    items.length ? [title + ":", ...items.map((item) => "- " + item)] : [];
  return [
    ...section("Reused", reused),
    ...section("Downloaded", downloaded),
    ...section("Created", receipt.created),
    ...section("Source not confirmed", unknown),
    ...section("Failed", failed ? [failed] : []),
  ];
}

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

  const selection =
    mode === "play" ? "play" : "development/" + (target ?? "gametest");
  const action = install ? "Install runtime" : "Check runtime";
  const receipt = install ? new RuntimeReport() : undefined;
  const fail = (
    code: string,
    component: string,
    diagnostic: string,
    next: string,
  ) =>
    report("FAIL", mode, [
      `${code} [${component}]. ${action} (${selection}). ${diagnostic}`,
      ...installationLines(receipt, component),
      "NEXT: " + next,
    ]);
  if (install && installing)
    return fail(
      "RUNTIME_BUSY",
      "runtime installation",
      "An installation is already running.",
      "Wait for the current installation to finish and review its result.",
    );
  if (install) installing = true;
  try {
    signal?.throwIfAborted();
    let missing: string[];
    if (mode === "play") missing = await play(cwd, install, signal, receipt);
    else {
      const {
        paths,
        tools,
        missing: prerequisites,
      } = await developmentPrerequisites(cwd, signal, install, receipt);
      missing = prerequisites;
      if (target === "client") {
        const { modLensMissing, prepareModLens } = await import("./modlens.ts");
        if (install && !missing.length)
          await prepareModLens(paths.buildRoot, signal, receipt);
        missing.push(...modLensMissing(paths.buildRoot));
      } else {
        const { gameTestMissing, gameTestReadinessMissing, prepareGameTest } =
          await import("../../tools/game-test/runtime.ts");
        if (tools) {
          const development = { ...paths, ...tools };
          if (install && !missing.length)
            await prepareGameTest(cwd, development, signal, receipt);
          missing.push(
            ...(await gameTestReadinessMissing(cwd, development, signal)),
          );
        } else missing.push(...gameTestMissing(paths.gradleHome));
      }
      assertGameBinding(cwd, paths.binding);
    }
    signal?.throwIfAborted();
    if (missing.length) {
      const names = missing.slice(0, 15).join(", ");
      const more = missing.length > 15 ? ` (${missing.length - 15} more)` : "";
      return fail(
        install ? "RUNTIME_INCOMPLETE" : "RUNTIME_MISSING",
        mode === "play"
          ? "play files"
          : target === "client"
            ? "client prerequisites"
            : "GameTest prerequisites",
        "Missing or invalid: " + names + more + ".",
        install
          ? "Inspect the named dependencies before retrying."
          : "For requested setup, run install_runtime with mode " +
              mode +
              (mode === "development"
                ? " and target " + (target ?? "gametest")
                : "") +
              ".",
      );
    }
    const { minecraft, neoforge, sdkMajor, gradle, modLens, zod } =
      readRuntimeTargets();
    return report("PASS", mode, [
      `${action} (${selection}) verified. ` +
        (mode === "play"
          ? `Minecraft Java Edition ${minecraft}, Java ${sdkMajor} and NeoForge ${neoforge} files are ready for the bound instance.`
          : `Minecraft Java Edition ${minecraft}, JDK ${sdkMajor}, the pinned NeoForge MDK and Gradle Wrapper, and the Gradle ${gradle} distribution passed checks. ` +
            (target === "client"
              ? `ModLens ${modLens} and Zod ${zod} archives passed checks. The client needs a graphical desktop.`
              : `GameTest development preparation for NeoForge ${neoforge} passed.`) +
            " Gradle may download other dependencies."),
      ...installationLines(receipt),
    ]);
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof RuntimeIssue)
      return fail(error.code, error.component, error.diagnostic, error.next);
    if (error instanceof PathIssue) {
      if (error.launcherGameFile)
        return fail(
          error.message,
          `Minecraft Java Edition ${readRuntimeTargets().minecraft}`,
          "Vanilla game files are missing or inconsistent. " +
            JSON.stringify(error.launcherGameFile).replace(
              /[^ -~]/g,
              (char) =>
                "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0"),
            ),
          launcherRepairNext,
        );
      return fail(
        error.message,
        "launcher profile or instance",
        "The workspace binding could not be verified.",
        "Run check_game_paths and resolve the reported issue.",
      );
    }
    const fileIssue = runtimeFileIssue(
      error,
      mode === "play" ? "launcher files or runtime cache" : "development cache",
    );
    if (fileIssue)
      return fail(
        fileIssue.code,
        fileIssue.component,
        fileIssue.diagnostic,
        fileIssue.next,
      );

    const code = error instanceof Error ? error.message : "";
    const messages: Record<string, [string, string, string]> = {
      LAUNCHER_BUSY: [
        "Minecraft Launcher",
        "Minecraft or Minecraft Launcher may be running.",
        "Close Minecraft and Minecraft Launcher, then retry.",
      ],
      REDIRECTED_RUNTIME_PATH: [
        "runtime directory",
        "A required file or directory is redirected.",
        "Check the runtime directory for links with the player before retrying.",
      ],
    };
    const known = messages[code];
    if (known) return fail(code, ...known);
    const internalCode = /^([A-Z][A-Z_0-9]+)(?:$|:)/.exec(code)?.[1];
    throw Error(
      internalCode
        ? internalCode + ": Runtime verification failed."
        : "RUNTIME_ERROR: Runtime verification failed.",
      { cause: error },
    );
  } finally {
    if (install) installing = false;
  }
}
