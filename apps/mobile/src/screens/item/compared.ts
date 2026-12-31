import { foldForSearch, isPaper, type ComparedRow, type ComparedSide, type Comparison, type Recording, type RecordingPaper } from "@inborn/core";

/** A list longer than this is searched, not scrolled. */
export const MANY = 8;

/** What a paper can be compared with: its own folder first, and the newest first. */
export function othersOf(row: Recording, recordings: readonly Recording[]): Recording[] {
  const near = (r: Recording) => row.folder !== null && r.folder === row.folder;
  return recordings.filter((r) => r.id !== row.id && isPaper(r) && r.origin !== "sample").sort((x, y) => Number(near(y)) - Number(near(x)) || y.createdAt - x.createdAt);
}

/** Papers found by their name or by the client they are kept under. */
export function named(papers: readonly Recording[], query: string): Recording[] {
  const wanted = foldForSearch(query.trim());
  return papers.filter((r) => foldForSearch(`${r.title} ${r.folder ?? ""}`).includes(wanted));
}

/** The one that came first is taken for the older version until the reader says otherwise. */
export const inOrder = (one: Recording, two: Recording): { a: string; b: string } => (one.createdAt <= two.createdAt ? { a: one.id, b: two.id } : { a: two.id, b: one.id });

export const hasPhoto = (papers: readonly RecordingPaper[]): boolean => papers.some((p) => p.kind === "photo");

/** A sentence cut where its changed words begin and end. */
export function pieces({ text, marks }: ComparedSide): { text: string; marked: boolean }[] {
  const out: { text: string; marked: boolean }[] = [];
  let at = 0;
  for (const [from, to] of marks) {
    if (from > at) out.push({ text: text.slice(at, from), marked: false });
    out.push({ text: text.slice(from, to), marked: true });
    at = to;
  }
  if (at < text.length) out.push({ text: text.slice(at), marked: false });
  return out;
}

export const numbersOf = ({ renumbered }: Comparison): string => renumbered.map((n) => `${n.before} → ${n.after}`).join(", ");

export interface ListWords {
  title: string;
  before: string;
  after: string;
  count: string;
  /** What was not or could not be read well, and what the list cannot tell. */
  notes: string[];
  numbers: string | null;
  kind: Record<ComparedRow["kind"], string>;
  page: (n: number) => string;
}

/** The list of changes as plain text, for whoever has to answer them. */
export function changesText(names: { before: string; after: string }, { rows }: Comparison, words: ListWords): string {
  const side = (label: string, s: ComparedSide | null) => (s ? [`${label}, ${words.page(s.page)}: ${s.text}`] : []);
  const list = rows.map((r, i) => [`${i + 1}. ${words.kind[r.kind]}`, ...side(words.before, r.before), ...side(words.after, r.after)].join("\n"));
  return `${[words.title, `${words.before}: ${names.before}\n${words.after}: ${names.after}`, words.count, ...list, words.numbers, words.notes.join("\n")].filter(Boolean).join("\n\n")}\n`;
}
