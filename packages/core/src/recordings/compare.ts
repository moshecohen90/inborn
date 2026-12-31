import { letters, readWords, settleLabels, type PaperWord as Word, type PaperWords as Read } from "./paperWords";
import { CJK } from "./transcript";
import type { TranscriptLine } from "./types";
import { align, NONE } from "./wordDiff";

/**
 * Two versions of one paper compared word by word. Only words count: line ends, page numbers, repeated headers and
 * new clause numbers are how a paper is laid out, not what it says.
 */
export interface ComparedSide {
  text: string;
  /** 1-based. */
  page: number;
  /** The line the change stands in, for opening the paper there. */
  line: number;
  /** Where the changed words stand in `text`. */
  marks: [from: number, to: number][];
}

export interface ComparedRow {
  kind: "changed" | "added" | "removed" | "moved";
  before: ComparedSide | null;
  after: ComparedSide | null;
}

export interface Comparison {
  /** In the order of the newer paper. */
  rows: ComparedRow[];
  /** Clauses that say the same under another number. */
  renumbered: { before: string; after: string }[];
  /** False for two papers that share next to nothing. */
  alike: boolean;
}

const isStart = (r: Read, i: number): boolean => r.starts.has(i);

/** Where the words from `i` on begin to be printed: with their clause number and an opening bracket, after the stop of the words before. */
function leadOf(r: Read, i: number): number {
  const start = r.starts.get(i);
  if (start) return start.at;
  const from = r.words[i - 1]!.to;
  const gap = r.text.slice(from, r.words[i]?.from ?? r.text.length);
  return from + /^(?:(?![\p{Ps}\p{Pi}])\S)*\s*/u.exec(gap)![0].length;
}
const tailOf = (r: Read, i: number): number => {
  const to = r.words[i - 1]!.to;
  const next = r.starts.get(i);
  if (next) return r.text.slice(0, next.at).trimEnd().length;
  return to + /^(?:(?![\p{Ps}\p{Pi}])\S)*/u.exec(r.text.slice(to, r.words[i]?.from ?? r.text.length))![0].length;
};

/** A stretch of words, [from, to). */
type Span = readonly [from: number, to: number];
interface Pair {
  a: Span;
  b: Span;
  /** The comma or stop after the last word is part of the change. */
  stops?: boolean;
}
const size = ([from, to]: Span): number => to - from;

const sameStop = (x?: Word, y?: Word): boolean => x?.stop === undefined || y?.stop === undefined || x.stop === y.stop;
const isEast = (key: string): boolean => key.length === 1 && CJK.test(key);

/** The changed stretches between two spans. */
function changes(A: Read, B: Read, { a, b }: Pair, same: (x: Word, y: Word) => boolean): Pair[] {
  const x = A.words.slice(a[0], a[1]);
  const y = B.words.slice(b[0], b[1]);
  const to = align(x.map(alignKey), y.map(alignKey));
  for (const [i, j] of to.entries()) if (j !== NONE && !same(x[i]!, y[j]!)) to[i] = NONE;
  const out: Pair[] = [];
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && to[i] === j) {
      i++;
      j++;
      continue;
    }
    const [i0, j0] = [i, j];
    while (i < x.length && to[i] === NONE) i++;
    j = i < x.length ? to[i]! : y.length;
    const stops = i > i0 && j > j0 && !sameStop(x[i - 1], y[j - 1]);
    if (stops || letters(x, i0, i) !== letters(y, j0, j)) out.push({ a: [a[0] + i0, a[0] + i], b: [b[0] + j0, b[0] + j], stops });
  }
  /* One word kept between two longer changes is chance, not something the reader looks for. */
  for (let k = 1; k < out.length; ) {
    const [p, q] = [out[k - 1]!, out[k]!];
    const kept = q.a[0] - p.a[1];
    const [left, right] = [p, q].map((c) => Math.max(size(c.a), size(c.b)));
    const single = kept === 1 && isEast(A.words[p.a[1]]!.key) && !A.text.slice(A.words[p.a[1]]!.to, A.words[q.a[0]]?.from).trim();
    if ((kept < left! && kept < right!) || single) out.splice(k - 1, 2, { a: [p.a[0], q.a[1]], b: [p.b[0], q.b[1]], stops: q.stops });
    else k++;
  }
  return out;
}

const alignKey = (w: Word): string => (w.ref ? "§" : w.key);

/** The sentences inside a span, by where they begin. */
function sentencesIn(r: Read, [from, to]: Span): Span[] {
  const cuts = [from];
  for (let i = from + 1; i < to; i++) if (isStart(r, i)) cuts.push(i);
  return from === to ? [] : cuts.map((c, i) => [c, cuts[i + 1] ?? to]);
}

/** Says how much two sentences have in common, a rare word more than "the". */
function likeness(A: Read, B: Read): (a: Span, b: Span) => number {
  const often = new Map<string, number>();
  for (const w of [...A.words, ...B.words]) often.set(alignKey(w), (often.get(alignKey(w)) ?? 0) + 1);
  const total = A.words.length + B.words.length;
  const weight = (k: string) => Math.log(1 + total / often.get(k)!) ** 2;
  const bag = (r: Read, [from, to]: Span) => {
    const out = new Map<string, number>();
    let sum = 0;
    for (let i = from; i < to; i++) {
      const k = alignKey(r.words[i]!);
      out.set(k, (out.get(k) ?? 0) + 1);
      sum += weight(k);
    }
    return { out, sum };
  };
  const kept = new Map<string, ReturnType<typeof bag>>();
  const of = (r: Read, s: Span) => {
    const id = `${r === A ? "a" : "b"}${s[0]}-${s[1]}`;
    let have = kept.get(id);
    if (!have) kept.set(id, (have = bag(r, s)));
    return have;
  };
  return (a, b) => {
    const [x, y] = [of(A, a), of(B, b)];
    let shared = 0;
    for (const [k, n] of x.out) {
      const m = y.out.get(k);
      if (m) shared += Math.min(n, m) * weight(k);
    }
    /* A sentence cut in half is still the same sentence, so the shorter side counts for more. */
    return (0.7 * shared) / Math.min(x.sum, y.sum) + (0.3 * shared) / Math.max(x.sum, y.sum);
  };
}
/** From here on two sentences are one sentence that was changed. */
const SAME_SENTENCE = 0.45;
/* With the same text before and after it, one sentence in the place of another is that sentence written anew. */
const SAME_PLACE = 0.2;

/** Which old sentence became which new one, in order; a sentence that was split or joined stays with its other half. */
function mates(as: readonly Span[], bs: readonly Span[], like: (a: Span, b: Span) => number): Pair[] {
  if (as.length === 1 && bs.length === 1 && like(as[0]!, bs[0]!) >= SAME_PLACE) return [{ a: as[0]!, b: bs[0]! }];
  const [n, m] = [as.length, bs.length];
  const score = new Float64Array((n + 1) * (m + 1));
  const pair = new Float64Array(n * m);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) {
      const s = like(as[i]!, bs[j]!);
      pair[i * m + j] = s;
      const both = s >= SAME_SENTENCE ? s * Math.min(size(as[i]!), size(bs[j]!)) + score[(i + 1) * (m + 1) + j + 1]! : -1;
      score[i * (m + 1) + j] = Math.max(both, score[(i + 1) * (m + 1) + j]!, score[i * (m + 1) + j + 1]!);
    }
  const out: Pair[] = [];
  let [i, j] = [0, 0];
  while (i < n || j < m) {
    const here = score[i * (m + 1) + j]!;
    if (i < n && here === score[(i + 1) * (m + 1) + j]!) out.push({ a: as[i++]!, b: [bs[j]?.[0] ?? bs[m - 1]?.[1] ?? 0, bs[j]?.[0] ?? bs[m - 1]?.[1] ?? 0] });
    else if (j < m && here === score[i * (m + 1) + j + 1]!) out.push({ a: [as[i]?.[0] ?? as[n - 1]?.[1] ?? 0, as[i]?.[0] ?? as[n - 1]?.[1] ?? 0], b: bs[j++]! });
    else out.push({ a: as[i++]!, b: bs[j++]! });
  }
  for (let k = 0; k < out.length - 1; ) {
    const [p, q] = [out[k]!, out[k + 1]!];
    const whole: Pair = { a: [p.a[0], q.a[1]], b: [p.b[0], q.b[1]] };
    const [paired, alone] = size(p.a) && size(p.b) ? [p, q] : [q, p];
    const side = size(alone.a) ? "a" : "b";
    const joined = size(paired.a) && size(paired.b) && !(size(alone.a) && size(alone.b)) && (side === "a" ? like(alone.a, paired.b) : like(paired.a, alone.b)) >= 0.7 && like(whole.a, whole.b) > like(paired.a, paired.b);
    if (joined) out.splice(k, 2, whole);
    else k++;
  }
  return out;
}

/** Work a phone can put down between two steps, so a long contract never holds the screen. */
export function* comparing(before: readonly TranscriptLine[], after: readonly TranscriptLine[], { photo = false } = {}): Generator<void, Comparison> {
  const A = yield* readWords(before);
  const B = yield* readWords(after);
  /* A comma is the first thing misread in a photo. */
  if (photo) for (const word of [...A.words, ...B.words]) word.stop = undefined;
  yield;
  const met = align(A.words.map(alignKey), B.words.map(alignKey));
  yield;
  const to = settleLabels(A, B, met);
  const [n, m] = [A.words.length, B.words.length];
  yield;

  const renamed = numbers(A, B, to);
  const same = (x: Word, y: Word) => (!x.ref || !y.ref || renamed(x.ref) === y.ref) && sameStop(x, y);

  /* A sentence that begins in one paper begins in the other too, when the words around that place are the same. */
  const cuts: [number, number][] = [[0, 0]];
  const cut = (i: number, j: number) => {
    const last = cuts[cuts.length - 1]!;
    if (i >= last[0] && j >= last[1] && (i > last[0] || j > last[1])) cuts.push([i, j]);
  };
  const kept = (i: number, j: number) => i >= 0 && i < n && to[i] === j;
  for (let i = 0, j = 0; i < n || j < m; ) {
    if (kept(i, j)) {
      /* Two words on each side, since single words meet by chance. */
      const through = kept(i - 1, j - 1) && kept(i - 2, j - 2) && kept(i + 1, j + 1);
      if ((isStart(A, i) && isStart(B, j)) || ((isStart(A, i) || isStart(B, j)) && through)) cut(i, j);
      i++;
      j++;
    } else {
      if (i > 0 && to[i - 1] === j - 1 && (i === n || isStart(A, i)) && (j === m || isStart(B, j))) cut(i, j);
      if (i < n && to[i] === NONE) i++;
      else j++;
    }
  }
  cut(n, m);

  const like = likeness(A, B);
  const units: (Pair & { changes: Pair[] })[] = [];
  for (let c = 1; c < cuts.length; c++) {
    const whole: Pair = { a: [cuts[c - 1]![0], cuts[c]![0]], b: [cuts[c - 1]![1], cuts[c]![1]] };
    let clean = size(whole.a) === size(whole.b);
    for (let i = whole.a[0]; clean && i < whole.a[1]; i++) clean = to[i] === whole.b[0] + i - whole.a[0] && same(A.words[i]!, B.words[to[i]!]!);
    if (clean) units.push({ ...whole, changes: [] });
    else for (const p of mates(sentencesIn(A, whole.a), sentencesIn(B, whole.b), like)) units.push({ ...p, changes: size(p.a) && size(p.b) ? changes(A, B, p, same) : [p] });
    if (c % 200 === 0) yield;
  }
  yield;
  return { rows: rowsOf(A, B, units, like, same), renumbered: renamed.list, alike: isAlike(to, n, m) };
}

export function compare(before: readonly TranscriptLine[], after: readonly TranscriptLine[], options?: { photo?: boolean }): Comparison {
  const steps = comparing(before, after, options);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

const isAlike = (to: Int32Array, n: number, m: number): boolean => {
  let kept = 0;
  /* Single words meet by chance in any two papers; four in a row do not. */
  for (let i = 0, run = 0; i <= to.length; i++) {
    if (i < to.length && to[i] !== NONE && (!run || to[i] === to[i - 1]! + 1)) run++;
    else {
      if (run >= 4) kept += run;
      run = i < to.length && to[i] !== NONE ? 1 : 0;
    }
  }
  return kept >= Math.min(n, m) * 0.15;
};

/** Which clause number became which, from the sentences that stayed together. */
function numbers(A: Read, B: Read, to: Int32Array): ((ref: string) => string) & { list: Comparison["renumbered"] } {
  const inB = new Int32Array(B.words.length + 1);
  const startsB = [...B.starts.keys()].sort((x, y) => x - y);
  for (const [s, from] of startsB.entries()) inB.fill(from, from, startsB[s + 1] ?? B.words.length);
  const became = new Map<string, string>();
  const startsA = [...A.starts.keys()].sort((x, y) => x - y);
  for (const [s, from] of startsA.entries()) {
    const was = A.starts.get(from)!.no;
    if (!was) continue;
    const votes = new Map<number, number>();
    const end = startsA[s + 1] ?? A.words.length;
    for (let i = from; i < end; i++) if (to[i] !== NONE) votes.set(inB[to[i]!]!, (votes.get(inB[to[i]!]!) ?? 0) + 1);
    const [best] = [...votes].sort((x, y) => y[1] - x[1]);
    const is = best && best[1] * 2 >= end - from ? B.starts.get(best[0])?.no : undefined;
    if (is && !became.has(was)) became.set(was, is);
  }
  const root = (no: string) => /^\d+/u.exec(no)?.[0] ?? no;
  const roots = new Map<string, string>();
  for (const [was, is] of became) if (!roots.has(root(was)) || root(was) === was) roots.set(root(was), root(is));
  const renamed = (ref: string): string => {
    const base = /^[\d.]+/u.exec(ref)?.[0];
    if (!base) return became.get(ref) ?? ref;
    const rest = ref.slice(base.length);
    return (became.get(base) ?? `${roots.get(root(base)) ?? root(base)}${base.slice(root(base).length)}`) + rest;
  };
  const list = [...became].filter(([was, is]) => was !== is && /\d|第/u.test(was) && !was.startsWith("(")).filter(([was, is]) => was === root(was) || is !== `${roots.get(root(was))}${was.slice(root(was).length)}` || !became.has(root(was)));
  return Object.assign(renamed, { list: list.map(([was, is]) => ({ before: was, after: is })) });
}

/** A row shorter than this says nothing without the words beside it. */
const FEW_WORDS = 4;

type Unit = Pair & { changes: Pair[] };

function rowsOf(A: Read, B: Read, units: Unit[], like: (a: Span, b: Span) => number, same: (x: Word, y: Word) => boolean): ComparedRow[] {
  const alone = (u: Unit, side: "a" | "b") => size(u[side]) > 0 && size(u[side === "a" ? "b" : "a"]) === 0;
  interface Row extends Unit {
    kind: ComparedRow["kind"];
    order: number;
  }
  const rows = units.flatMap((u, order): Row[] => (u.changes.length ? [{ ...u, order, kind: alone(u, "a") ? "removed" : alone(u, "b") ? "added" : "changed" }] : []));

  /* Taken out here and put in there is one move, also when a word changed on the way. */
  const added = rows.filter((r) => r.kind === "added");
  const byLetters = new Map(added.map((r) => [letters(B.words, ...r.b), r]));
  for (const gone of rows.filter((r) => r.kind === "removed")) {
    let found = byLetters.get(letters(A.words, ...gone.a));
    if (found?.kind !== "added") found = undefined;
    if (!found && size(gone.a) >= 2 * FEW_WORDS) {
      const [best] = added.filter((r) => r.kind === "added" && size(r.b) >= 2 * FEW_WORDS).map((r) => ({ r, s: like(gone.a, r.b) })).sort((x, y) => y.s - x.s);
      if (best && best.s >= 0.8) found = best.r;
    }
    if (!found) continue;
    found.kind = "moved";
    found.a = gone.a;
    found.changes = changes(A, B, found, same);
    rows.splice(rows.indexOf(gone), 1);
  }

  /* Sentences that came, went or moved together are one change. */
  for (let k = 1; k < rows.length; ) {
    const [p, q] = [rows[k - 1]!, rows[k]!];
    const together = p.kind === q.kind && p.kind !== "changed" && (p.kind === "added" || p.a[1] === q.a[0]) && (p.kind === "removed" || p.b[1] === q.b[0]) && !(p.kind === "removed" ? newClause(A, p.a, q.a) : newClause(B, p.b, q.b));
    if (together) rows.splice(k - 1, 2, { ...p, a: size(q.a) ? [p.a[0], q.a[1]] : p.a, b: size(q.b) ? [p.b[0], q.b[1]] : p.b, changes: p.kind === "moved" ? [...p.changes, ...q.changes] : [{ a: size(q.a) ? [p.a[0], q.a[1]] : p.a, b: size(q.b) ? [p.b[0], q.b[1]] : p.b }] });
    else k++;
  }

  /* One figure in the place of another shares no word with it, and is still one change. */
  for (let k = 1; k < rows.length; k++) {
    const [p, q] = [rows[k - 1]!, rows[k]!];
    if (p.kind !== "removed" || q.kind !== "added" || p.a[1] !== q.a[0] || p.b[1] !== q.b[0] || Math.max(weightOf(A, p.a), weightOf(B, q.b)) >= FEW_WORDS) continue;
    const whole: Pair = { a: p.a, b: q.b };
    rows.splice(k - 1, 2, { ...p, ...whole, kind: "changed", changes: changes(A, B, whole, same) });
  }

  for (const row of rows) {
    if (row.kind === "moved") continue;
    const short = () => Math.min(...[row.a, row.b].filter(size).map((s) => weightOf(s === row.a ? A : B, s))) < FEW_WORDS;
    /* The words before it are usually what a bare figure belongs to: a row of a table, a label. */
    for (const step of [-1, 1]) {
      const beside = units[row.order + step];
      if (!short() || !beside || beside.changes.length || !size(beside.a) || !size(beside.b)) continue;
      if (row.kind !== "changed" && Math.max(size(row.a), size(row.b)) >= FEW_WORDS) continue;
      const grow = (s: Span, t: Span): Span => (step < 0 ? [t[0], s[1]] : [s[0], t[1]]);
      row.a = size(row.a) ? grow(row.a, beside.a) : beside.a;
      row.b = size(row.b) ? grow(row.b, beside.b) : beside.b;
      row.kind = "changed";
    }
  }
  return rows.map((r) => ({
    kind: r.kind,
    before: size(r.a) ? sideOf(A, r.a, r.kind === "removed" ? [] : r.changes.map((c) => ({ span: c.a, stops: c.stops }))) : null,
    after: size(r.b) ? sideOf(B, r.b, r.kind === "added" ? [] : r.changes.map((c) => ({ span: c.b, stops: c.stops }))) : null,
  }));
}

/* Five Han characters say about as much as three words. */
const weightOf = (r: Read, [from, to]: Span): number => {
  let sum = 0;
  for (let i = from; i < to; i++) sum += isEast(r.words[i]!.key) ? 0.6 : 1;
  return sum;
};

/** Two added clauses are two changes; a heading and the sentences under it are one. */
const newClause = (r: Read, p: Span, q: Span): boolean => {
  return !!r.starts.get(q[0])?.no && size(p) > 8;
};

function sideOf(r: Read, [from, to]: Span, changed: readonly { span: Span; stops?: boolean }[]): ComparedSide {
  const lead = leadOf(r, from);
  const text = r.text.slice(lead, tailOf(r, to));
  const marks = changed
    .filter(({ span }) => size(span))
    .map(({ span: [x, y], stops }): [number, number] => {
      const after = stops ? /^[\p{Pe}\p{Pf}"']*[,;:.、。，；：]?/u.exec(r.text.slice(r.words[y - 1]!.to))![0].length : 0;
      let [start, stop] = [r.words[x]!.from - lead, r.words[y - 1]!.to - lead + after];
      /* A Korean word is compared by its syllables and read as a whole. */
      if (/[가-힯]/u.test(text.slice(start, stop))) {
        while (start > 0 && /[가-힯\p{N}]/u.test(text[start - 1]!)) start--;
        while (stop < text.length && /[가-힯\p{N}]/u.test(text[stop]!)) stop++;
      }
      return [start, stop];
    })
    .reduce<[number, number][]>((out, mark) => {
      const last = out[out.length - 1];
      if (last && mark[0] <= last[1]) last[1] = Math.max(last[1], mark[1]);
      else out.push(mark);
      return out;
    }, []);
  const at = lead + (marks[0]?.[0] ?? 0);
  let place = r.lines[0]!;
  for (const line of r.lines) if (line.at <= at) place = line;
  return { text: text.replace(/\n/gu, " "), page: place.page, line: place.no, marks };
}
