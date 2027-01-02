import fs from "node:fs";
import { join } from "node:path";

export function publicLogLine(line: string) {
  return !/token|password|credential|uuid|user ?name|xuid|user properties|session id|clientid|args \[|access key/i.test(
    line,
  );
}

export function archiveRound(
  game: string,
  folder: string,
  world: string,
  snapshot: string,
) {
  fs.mkdirSync(join(folder, "logs"));
  fs.writeFileSync(join(folder, "logs/latest.log"), snapshot, { flag: "wx" });
  const save = join("saves", world);
  if (!fs.existsSync(join(game, save))) return;
  try {
    fs.renameSync(join(game, save), join(folder, save));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return `SAVE_ARCHIVE_FAILED: ${code}. The save remains in the client game directory.`;
  }
}

export function failureReason(
  report: { runId: string; reason?: string },
  log: string,
) {
  const reason = report.reason || "PROBE_FAILED";
  if (reason !== "WORLD_OPEN_FAILED" && reason !== "TIMEOUT_joining")
    return reason;
  const start = log.lastIndexOf(report.runId + " joining at ");
  if (start < 0) return reason;
  const entry = log
    .slice(start)
    .split(/\r?\n(?=\[)/)
    .find((line) =>
      line.includes(
        "WorldOpenFlows/]: Failed to load datapacks, can't proceed with server load",
      ),
    );
  if (!entry) return reason;
  const [, exception, ...trace] = entry.split(/\r?\n/);
  const cause =
    trace.filter((line) => line.startsWith("Caused by: ")).at(-1) || exception;
  if (!cause || !publicLogLine(cause)) return reason;
  const detail = cause
    .replace(/^Caused by: /, "")
    .trim()
    .slice(0, 180);
  const loopback = "Unable to establish loopback connection";
  const context =
    entry.includes(loopback) && !detail.includes(loopback)
      ? loopback + ". "
      : "";
  return reason + ": " + context + detail;
}
