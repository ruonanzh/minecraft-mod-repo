// Mirrors pi-desktop/extensions/game-helper-guard.ts.
export function assertWritableSession(ctx: {
  sessionManager: { getEntries(): readonly unknown[] };
}) {
  const entries = ctx?.sessionManager?.getEntries?.();
  if (
    !Array.isArray(entries) ||
    entries.some((e) => e?.type === "custom" && e.customType === "game-helper")
  )
    throw Error("ERR_READ_ONLY: Use a mod creation session for changes.");
}
