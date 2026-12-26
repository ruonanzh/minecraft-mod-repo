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

function report(status: "PASS" | "FAIL", lines: string[]) {
  return {
    content: [
      { type: "text" as const, text: status + ": " + lines.join("\n") },
    ],
    details: { ok: status === "PASS" },
  };
}

let installing = false;
export async function runRuntime(
  cwd: string,
  install: boolean,
  signal?: AbortSignal,
) {
  const action = install ? "Install runtime" : "Check runtime";
  const receipt = install ? new RuntimeReport() : undefined;
  const fail = (
    code: string,
    component: string,
    diagnostic: string,
    next: string,
  ) =>
    report("FAIL", [
      `${code} [${component}]. ${action}. ${diagnostic}`,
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
    const playGaps = await play(cwd, install, signal, receipt);
    const incomplete = (gaps: string[]) =>
      fail(
        install ? "RUNTIME_INCOMPLETE" : "RUNTIME_MISSING",
        "workspace",
        gaps.join(" "),
        install
          ? "Inspect the named dependencies before retrying."
          : "For requested setup, run install_runtime without arguments.",
      );
    const state = (label: string, gaps: string[]) =>
      label +
      (gaps.length
        ? " missing or invalid: " + gaps.slice(0, 15).join(", ")
        : " ready") +
      ".";
    if (install && playGaps.length)
      return incomplete([state("Play", playGaps)]);
    const { paths, tools, missing } = await developmentPrerequisites(
      cwd,
      signal,
      install,
      receipt,
    );
    const { modLensMissing, prepareModLens } = await import("./modlens.ts");
    if (tools && !missing.length) {
      const build = await import("./build-runtime.ts");
      const dev = { ...paths, ...tools };
      if (install) await build.prepareBuild(cwd, dev, signal, receipt);
      missing.push(...(await build.buildReadinessMissing(cwd, dev, signal)));
    }
    if (install && !missing.length)
      await prepareModLens(paths.buildRoot, signal, receipt);
    const clientGaps = modLensMissing(paths.buildRoot);
    assertGameBinding(cwd, paths.binding);
    signal?.throwIfAborted();
    if (playGaps.length || missing.length || clientGaps.length)
      return incomplete([
        state("Play", playGaps),
        state("Build", missing),
        state("Client tools", clientGaps),
      ]);
    const { minecraft, neoforge, sdkMajor, gradle, modLens, zod } =
      readRuntimeTargets();
    return report("PASS", [
      action +
        " verified. Minecraft Java Edition " +
        minecraft +
        " and NeoForge " +
        neoforge +
        " ready. JDK " +
        sdkMajor +
        ", MDK, Gradle " +
        gradle +
        " and the client test helper are ready. ModLens " +
        modLens +
        " and Zod " +
        zod +
        " archives verified. Client tests require a graphical desktop. No game was launched.",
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
      "launcher files or runtime cache",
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
