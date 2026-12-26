/* 16 kHz mono PCM, and the free space below which the recorder refuses to start (modules/recorder: twice its stopping point of 40 MiB). */
const BYTES_PER_MINUTE = 16_000 * 2 * 60;
export const RECORDER_NEEDS_BYTES = 2 * 40 * 1024 * 1024;
const RECORDER_STOPS_BYTES = RECORDER_NEEDS_BYTES / 2;
const TIGHT_MINUTES = 60;

/** What the free space means for a recording about to start; null when there is plenty. */
export function recordingSpace(freeBytes: number): { kind: "full" } | { kind: "space"; minutes: number } | null {
  if (freeBytes < RECORDER_NEEDS_BYTES) return { kind: "full" };
  const minutes = Math.floor((freeBytes - RECORDER_STOPS_BYTES) / BYTES_PER_MINUTE);
  return minutes < TIGHT_MINUTES ? { kind: "space", minutes } : null;
}
