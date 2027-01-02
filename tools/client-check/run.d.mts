import type { developmentPaths } from "../../.pi/lib/runtime.ts";
export function runProbe(
  paths: Awaited<ReturnType<typeof developmentPaths>> & {
    build: { key: string; helper: string; classpath: string[] };
  },
  id: string,
  folder: string,
  signal?: AbortSignal,
  offline?: boolean,
): Promise<{
  code: number;
  stdout: string;
  stderr: string;
  helperSha256: string;
  reused: boolean;
  compileMs: number;
  clientRun?: string;
  clientReused?: boolean;
  archiveError?: string;
}>;
