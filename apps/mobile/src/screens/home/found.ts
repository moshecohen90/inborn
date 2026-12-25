import type { TranscriptLine } from "@inborn/core";

/** The sentence a search shows and where it leads. A dictation is read in its clean text; words that only the voice said are shown, and opened, as they were said. */
export function found(line: Pick<TranscriptLine, "text" | "clean">, words: string, dictated: boolean): { text: string; spoken: boolean } {
  const clean = dictated ? line.clean : null;
  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
  const inClean = !!clean && wanted.every((w) => clean.toLowerCase().includes(w));
  return inClean ? { text: clean, spoken: false } : { text: line.text, spoken: true };
}
