import type { developmentPaths } from "../../.pi/lib/runtime.ts";
export function runProbe(
  paths: Awaited<ReturnType<typeof developmentPaths>>,
  id: string,
  folder: string,
  signal?: AbortSignal,
  compileOnly?: boolean,
  offline?: boolean,
  hidden?: boolean,
): Promise<{ code: number; stdout: string; stderr: string }>;
