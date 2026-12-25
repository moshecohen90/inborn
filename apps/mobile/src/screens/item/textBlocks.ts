import { isPaper, paperText, paragraphs, type Recording, type TranscriptLine } from "@inborn/core";

const PAUSE_MS = 2000;
const BLOCK_MS = 30_000;
/* A clean text is read as prose: it breaks where the speaker paused, not twice a minute. */
const PROSE_MS = 120_000;

export interface TextBlock {
  key: string;
  /** Where it begins; a page is named once. */
  place: string | null;
  lines: TranscriptLine[];
}

/** The text as it is read: a talk in stretches of half a minute, a paper as its paragraphs stand on it, a clean text as prose. */
export function textBlocks(row: Recording, lines: readonly TranscriptLine[], place: (ms: number) => string, prose = false): TextBlock[] {
  if (prose) return paragraphs(lines, PAUSE_MS, PROSE_MS).map((p) => ({ key: String(p.lines[0]!.no), place: null, lines: p.lines }));
  if (!isPaper(row)) return paragraphs(lines, PAUSE_MS, BLOCK_MS).map((p) => ({ key: String(p.lines[0]!.no), place: place(p.startMs), lines: p.lines }));
  return paperText(lines).map((p, i, all) => ({ key: String(p.lines[0]!.no), place: p.page === all[i - 1]?.page ? null : place(p.lines[0]!.startMs), lines: p.lines }));
}

/** A dictation without its slips of the tongue; what was only "er" is gone. */
export const cleanLines = (lines: readonly TranscriptLine[]): TranscriptLine[] => lines.flatMap((l) => ((l.clean ?? l.text) ? [{ ...l, text: l.clean ?? l.text }] : []));
