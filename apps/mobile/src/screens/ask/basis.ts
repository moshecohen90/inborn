import type { AskedLine, AskSource } from "@inborn/core";

/** Whether every line an answer was written from is still there, word for word. */
export const stands = (basis: readonly AskedLine[], now: readonly AskSource[]): boolean =>
  basis.every((l) => now.find((s) => s.recordingId === l.recordingId)?.lines.some((x) => x.no === l.no && x.text === l.text));
