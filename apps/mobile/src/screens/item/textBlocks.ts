import { isPaper, PAGE_MS, pageAt, paperText, paragraphs, type Recording, type TranscriptLine } from "@inborn/core";

const PAUSE_MS = 2000;
const BLOCK_MS = 30_000;
/* A clean text is read as prose: it breaks where the speaker paused, not twice a minute. */
const PROSE_MS = 120_000;

export interface TextBlock {
  key: string;
  /** Where it begins; a page is named once. */
  place: string | null;
  /** None: this page could not be read. */
  lines: TranscriptLine[];
  page?: number;
}

/** Pages there is a picture of and no word from: whoever relies on the text has to know. */
export function unreadPages(row: Recording, lines: readonly TranscriptLine[], shown: (page: number) => boolean): number[] {
  const read = new Set(lines.map((l) => pageAt(l.startMs)));
  return Array.from({ length: Math.round(row.durationMs / PAGE_MS) }, (_, i) => i + 1).filter((page) => !read.has(page) && shown(page));
}

/** The text as it is read: a talk in stretches of half a minute, a paper as its paragraphs stand on it, a clean text as prose. */
export function textBlocks(row: Recording, lines: readonly TranscriptLine[], place: (ms: number) => string, prose = false, unread: readonly number[] = []): TextBlock[] {
  if (prose) return paragraphs(lines, PAUSE_MS, PROSE_MS).map((p) => ({ key: String(p.lines[0]!.no), place: null, lines: p.lines }));
  if (!isPaper(row)) return paragraphs(lines, PAUSE_MS, BLOCK_MS).map((p) => ({ key: String(p.lines[0]!.no), place: place(p.startMs), lines: p.lines }));
  const read = paperText(lines).map((p, i, all) => ({ key: String(p.lines[0]!.no), page: p.page, place: p.page === all[i - 1]?.page ? null : place(p.lines[0]!.startMs), lines: p.lines }));
  return [...read, ...unread.map((page) => ({ key: `page-${page}`, page, place: place((page - 1) * PAGE_MS), lines: [] }))].sort((a, b) => a.page - b.page);
}
