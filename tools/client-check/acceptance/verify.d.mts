export function verify(
  folder: string,
  input: unknown,
  context: unknown,
  read?: (file: string, enc?: BufferEncoding) => string | Buffer,
): { status: string; reason?: string };
