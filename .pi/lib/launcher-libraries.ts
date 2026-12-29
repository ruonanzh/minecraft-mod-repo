import assert from "node:assert/strict";
import { join } from "node:path";
import type { Pin } from "./runtime-files.ts";

export type LauncherLibrary = {
  name: string;
  rules?: { os?: { name: string }; action: string }[];
  downloads: { artifact: Pin & { path: string } };
};

export function selectLibrary(
  lib: LauncherLibrary,
  platform = process.platform,
  arch = process.arch,
) {
  const os =
    platform === "win32" ? "windows" : platform === "darwin" ? "osx" : null;
  assert(os && ["x64", "arm64"].includes(arch), "UNSUPPORTED_PLATFORM");
  let allowed = !lib.rules;
  for (const rule of lib.rules ?? []) {
    if (rule.os?.name && rule.os.name !== os) continue;
    allowed = rule.action === "allow";
  }
  const classifier = lib.name.split(":").at(-1)!;
  const native = os === "windows" ? "windows" : "macos";
  return (
    allowed &&
    (!classifier.startsWith("natives-") ||
      classifier === "natives-" + native + (arch === "arm64" ? "-arm64" : ""))
  );
}
export function libraryFile(root: string, path: string) {
  assert(
    typeof path === "string" &&
      path
        .split("/")
        .every(
          (part) => /^[\w.+-]+$/.test(part) && part !== "." && part !== "..",
        ) &&
      path.endsWith(".jar"),
    "LIBRARY_PATH",
  );
  return join(root, path);
}
