import type { RecordingHit, TranscriptLine } from "@inborn/core";

/** The sentence a search shows and where it leads. A dictation is read in its clean text; words that only the voice said are shown, and opened, as they were said. */
export function found(line: Pick<TranscriptLine, "text" | "clean">, words: string, dictated: boolean): { text: string; spoken: boolean } {
  const clean = dictated ? line.clean : null;
  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
  const inClean = !!clean && wanted.every((w) => clean.toLowerCase().includes(w));
  return inClean ? { text: clean, spoken: false } : { text: line.text, spoken: true };
}

/** The lines found in a recording come right under it, so its name is said once. */
export function byRecording(hits: readonly RecordingHit[]): RecordingHit[] {
  const together = new Map<string, RecordingHit[]>();
  for (const h of hits) together.set(h.recordingId, [...(together.get(h.recordingId) ?? []), h]);
  return [...together.values()].flat();
}
