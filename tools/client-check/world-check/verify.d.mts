export { verify } from "../acceptance/verify.mjs";
export function measurePixels(
  folder: string,
  java: string,
  signal?: AbortSignal,
): Promise<number[][]>;
