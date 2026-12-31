import { joinText, sentences } from "./transcript";
import type { Recording, RecordingPaper, TranscriptLine } from "./types";

/**
 * A letter or a document kept on its own is an item like a recording: its sentences are the lines notes and answers
 * point at, and a line's time says where it stands: the page, and within it the paragraph.
 */
export const PAGE_MS = 5000;
/* Leaves more than a pause between two pages, so the notes are cut there first. */
const LAST_PARAGRAPH = 3000;

/** The example that comes with the app is a paper too. */
export const isPaper = (r: Pick<Recording, "origin">): boolean => r.origin === "paper" || r.origin === "sample";

/** Up to here the notes are written unasked. A thick file would keep the phone busy for hours nobody asked for; the example is nobody's paper. */
export const AUTO_PAGES = 20;
export const notesOnRequest = (r: Pick<Recording, "origin" | "durationMs">): boolean => r.origin === "sample" || (isPaper(r) && r.durationMs > AUTO_PAGES * PAGE_MS);

/** 1-based. */
export const pageAt = (ms: number): number => Math.floor(ms / PAGE_MS) + 1;

/** The kept file a page (1-based) was read from, and its place in that file; null where the file has no pages to look at. */
export function pageSource(papers: readonly RecordingPaper[], page: number): { paper: RecordingPaper; index: number } | null {
  const paper = papers.find((p) => p.kind !== "file" && page >= p.firstPage && page < p.firstPage + p.pages);
  return paper ? { paper, index: page - paper.firstPage } : null;
}

const LIST_LINE = /^\s*(?:[-*•·–]|\d{1,2}[.)]|[a-z][.)]|[가나다라마바사아자차카타파하][.)])\s/iu;
const STOPS = /[.!?…:。！？：]["”’)]?$/u;
/** "Sehr geehrte Frau Krüger," under the subject line of a letter. */
export const SALUTATION = /^\p{Lu}.*[,:]$/u;
/** "Cleaning £720.00", "客廳 22,000 元", "2027년 1월 15일: 3,000만 원": a name with its figure at the end, and no clause inside. */
const ROW = /^(?!\p{Ll})(?!.*(?:[、。，；;]|[.,!?]\s)).*\p{L}.*\d[\d.,:/]*\s?(?:[\p{Sc}%]|\p{L}{1,4}|[만억천]\s?원)?$/u;
/** "metformin 850 mg twice a day, 90 days" */
const DOSE = /^\p{L}\S*(?:\s\p{L}\S*)?\s\d[\d.,/]*\s?(?:mg|mcg|µg|g|ml|mL|IU|IE|UI|%)(?!\p{L})/u;
/* A full line may break a Korean word or a date in two; no word starts with these, and "다." is an ending only after a verb. */
const KO_BROKEN = /[가-힣]\n(?:을|를|는|의|에|에서|에게|으로|와|과|까지|부터|니다|습니다|십시오|시오)(?=[\s.,)]|$)|[니한된인는았었였겠있없같]\n다\.(?=\s|$)/u;
const DATE_BROKEN = /(?:^|\s)(?:\d{4}|['’‘]\d{2})\.(?:\n\d{1,2}\.\s?\d{1,2}\.|\s?\d{1,2}\.\n\d{1,2}\.)(?!\d)/u;
const isRow = (line = "") => ROW.test(line) || DOSE.test(line);

/** The paragraphs of a page. A scan and a PDF end every printed line with a break; only the ones that end a thought are kept. */
export function paperParagraphs(page: string): string[] {
  const out: string[] = [];
  const blocks = page
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((block) =>
      block
        .split("\n")
        .map((l) => l.replace(/\s+/g, " ").trim())
        .filter((l) => /[\p{L}\p{N}]/u.test(l)),
    );
  const width = Math.max(0, ...blocks.flat().map((l) => l.length));
  for (const lines of blocks) {
    let open = "";
    /* One line ending in a figure may be a sentence going on; two in a row are a list of sums or doses. */
    const row = (i: number) => isRow(lines[i]) && (isRow(lines[i - 1]) || isRow(lines[i + 1]));
    for (const [i, line] of lines.entries()) {
      const previous = lines[i - 1];
      /* A line that stops well before the margin was ended on purpose: an address, a row of a form, the end of a paragraph. */
      const across = `${previous}\n${line}`;
      const word = KO_BROKEN.test(across);
      const ended = previous !== undefined && !word && !DATE_BROKEN.test(across) && (LIST_LINE.test(line) || row(i) || row(i - 1) || previous.length < width * 0.6 || ((STOPS.test(previous) || (SALUTATION.test(line) && line.length < width * 0.6)) && previous.length < width * 0.85));
      if (!open || ended) {
        if (open) out.push(open);
        open = line;
      } else if (/\p{L}[-­]$/u.test(open) && /^\p{Ll}/u.test(line)) open = open.slice(0, -1) + line;
      else open = word ? open + line : joinText(open, line);
    }
    if (open) out.push(open);
  }
  return out;
}

/** Pages as numbered lines; `after` is what is already there when a page is added to a paper. */
export function paperLines(pages: readonly string[], after: { pages: number; lines: number } = { pages: 0, lines: 0 }): TranscriptLine[] {
  const out: TranscriptLine[] = [];
  let no = after.lines;
  for (const [p, page] of pages.entries()) {
    const start = (after.pages + p) * PAGE_MS;
    for (const [i, paragraph] of paperParagraphs(page).entries()) {
      const at = start + Math.min(i, LAST_PARAGRAPH);
      for (const text of sentences(paragraph)) out.push({ no: ++no, startMs: at, endMs: at, text });
    }
  }
  return out;
}

export interface PaperParagraph {
  page: number;
  lines: TranscriptLine[];
}

/** The lines as they stand on the paper, for reading. */
export function paperText(lines: readonly TranscriptLine[]): PaperParagraph[] {
  const out: PaperParagraph[] = [];
  for (const line of lines) {
    const last = out[out.length - 1];
    if (last && last.lines[0]!.startMs === line.startMs) last.lines.push(line);
    else out.push({ page: pageAt(line.startMs), lines: [line] });
  }
  return out;
}
