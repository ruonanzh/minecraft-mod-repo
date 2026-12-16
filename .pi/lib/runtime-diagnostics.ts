export class RuntimeIssue extends Error {
  readonly code: string;
  readonly component: string;
  readonly diagnostic: string;
  readonly next: string;

  constructor(
    code: string,
    component: string,
    diagnostic: string,
    next: string,
    cause?: unknown,
  ) {
    super(code, { cause });
    this.code = code;
    this.component = component;
    this.diagnostic = diagnostic;
    this.next = next;
  }
}

export function runtimeFileIssue(error: unknown, component: string) {
  const failure = error as
    (NodeJS.ErrnoException & { path?: string }) | undefined;
  const code = failure?.code;
  const parts = failure?.path?.split(/[\\/]/) ?? [];
  const file = parts.findLast((part) =>
    [
      "launcher_profiles.json",
      "launcher_profiles_microsoft_store.json",
      "bootstrap",
      "gradle-home",
      "libraries",
      "versions",
      "mods",
    ].includes(part),
  );
  const location = file ? ` in ${file}` : "";
  if (code === "EACCES" || code === "EPERM" || code === "EROFS")
    return new RuntimeIssue(
      "RUNTIME_PERMISSION",
      component,
      `The file operation${location} failed (${code}).`,
      "Restore access to the launcher directory or runtime cache, then retry.",
      error,
    );
  if (code === "ENOSPC" || code === "EDQUOT")
    return new RuntimeIssue(
      "RUNTIME_DISK_SPACE",
      component,
      `The file operation${location} failed (${code}).`,
      "Free space on the affected drive or clear its disk quota, then retry.",
      error,
    );
  if (code === "EBUSY")
    return new RuntimeIssue(
      "RUNTIME_BUSY",
      component,
      `A required file${location} is busy.`,
      "Close Minecraft, Minecraft Launcher, and any process using the file, then retry.",
      error,
    );
}

export function downloadIssue(
  code: string,
  component: string,
  host: string,
  cause?: unknown,
) {
  const status = /^RUNTIME_DOWNLOAD_([1-5]\d\d)$/.exec(code)?.[1];
  if (status)
    return new RuntimeIssue(
      code,
      component,
      `The download request through ${host} returned HTTP ${status}.`,
      status === "403" || status === "407"
        ? "Check network and proxy access to the download host before retrying."
        : status === "404"
          ? "Stop. The download source is unavailable. Ask the maintainer to check the pinned source."
          : status === "429" || status.startsWith("5")
            ? "Wait for the download host to recover, then retry."
            : "Ask the maintainer to check the download source before retrying.",
      cause,
    );
  const messages: Record<string, [string, string]> = {
    RUNTIME_DOWNLOAD_NETWORK: [
      "could not be reached or the transfer stopped.",
      "Check network and proxy access to the download host before retrying.",
    ],
    RUNTIME_DOWNLOAD_RESPONSE: [
      "returned an unusable response.",
      "Check network and proxy access to the download host before retrying.",
    ],
    RUNTIME_SIZE: [
      "returned a download with an unexpected size. The download was rejected.",
      "Check the pinned source and proxy response before retrying.",
    ],
    RUNTIME_DIGEST: [
      "returned a download with an unexpected digest. The download was rejected.",
      "Check the pinned source and proxy response before retrying.",
    ],
  };
  const message = messages[code];
  if (message)
    return new RuntimeIssue(
      code,
      component,
      host + " " + message[0],
      message[1],
      cause,
    );
}

// Render only recognized facts from child process output. Logs can contain
// credentials, command-line arguments, paths, and arbitrary remote responses.
export function processDiagnostic(
  output: string,
  code: number,
  tasks?: readonly string[],
) {
  const task = /Execution failed for task ':([\w]{1,100})'\./.exec(output)?.[1];
  const recognized = [
    "createMinecraftArtifacts",
    "compileJava",
    "processResources",
    "downloadAssets",
  ];
  const location =
    task && tasks && (tasks.includes(task) || recognized.includes(task))
      ? `Gradle task ${task}`
      : tasks
        ? `Gradle task ${tasks.at(-1)}`
        : "The installer";
  const status =
    /(?:status code:?\s*|HTTP(?:\/\d(?:\.\d)?)?\s+)([45]\d\d)\b/i.exec(
      output,
    )?.[1];
  const source =
    /https:\/\/(maven\.neoforged\.net|libraries\.minecraft\.net|piston-data\.mojang\.com|repo\.maven\.apache\.org|plugins\.gradle\.org|services\.gradle\.org|downloads\.gradle\.org)(?:\/|['"\s])/i.exec(
      output,
    )?.[1];
  const rules: [RegExp, string, string][] = [
    [
      /access (?:is )?denied|permission denied|read-only file system/i,
      "The process reported a permissions error.",
      "Restore access to the launcher files or runtime cache before retrying.",
    ],
    [
      /no space left|not enough space|disk quota exceeded/i,
      "The process reported insufficient disk space.",
      "Free space on the affected drive before retrying.",
    ],
    [
      /UnknownHostException|PKIX path building failed|SSLHandshakeException|connection (?:reset|refused|timed out)/i,
      "The process reported a network or certificate error.",
      "Check network and proxy access before retrying.",
    ],
    [
      /could not (?:resolve|download|find) (?:all |any )?(?:files|dependencies|artifacts)|could not resolve [\w.]+:/i,
      "The process could not resolve a required dependency.",
      "Check dependency repository access before retrying.",
    ],
    [
      /cannot find a Java installation|no matching toolchains/i,
      "Gradle could not find a compatible JDK.",
      "Check the Java 21 toolchain before retrying.",
    ],
    [
      /distribution verification failed|checksum verification failed/i,
      "The process rejected a file checksum.",
      "Check the pinned files before retrying.",
    ],
    [
      /UnsupportedClassVersionError|unsupported class file major version/i,
      "Java rejected the class file version.",
      "Check the Java 21 version and pinned build tools before retrying.",
    ],
    [
      /OutOfMemoryError|Java heap space|could not reserve enough space/i,
      "Java reported insufficient memory.",
      "Free system memory before retrying.",
    ],
    [
      /could not (?:read|acquire) (?:the )?lock|timeout waiting to lock/i,
      "Gradle could not acquire a cache lock.",
      "Wait for other Gradle processes to finish before retrying.",
    ],
    [
      /ZipException|zip END header not found/i,
      "The process could not read an archive.",
      "Check the pinned archives before retrying.",
    ],
  ];
  const match = rules.find(([pattern]) => pattern.test(output));
  const detail = status
    ? `The process reported HTTP ${status}${source ? " for " + source : ""}.`
    : (match?.[1] ?? "The process did not report a recognized cause.");
  const next =
    status === "404"
      ? "Stop. Ask the maintainer to check the unavailable dependency source."
      : status === "403" || status === "407"
        ? "Check network and proxy access before retrying."
        : status === "429" || status?.startsWith("5")
          ? "Wait for the dependency source to recover, then retry."
          : (match?.[2] ??
            "Review the failing component with the maintainer before retrying.");
  return {
    diagnostic: code
      ? `${location} failed (exit code ${code}). ${detail}`
      : `${location} exited without confirming success. ${detail}`,
    next,
  };
}
