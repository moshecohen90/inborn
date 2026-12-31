import { paperText } from "./paper";
import { CJK, joinText, SENTENCE_END } from "./transcript";
import type { TranscriptLine } from "./types";
import { NONE } from "./wordDiff";

/** One word of a paper, as it is compared (`key`) and where it is printed. */
export interface PaperWord {
  key: string;
  from: number;
  to: number;
  /** The clause number a "clause 5" points at. */
  ref?: string;
  /** Looks like a clause number or a page number, but nothing around it proves it. */
  loose?: boolean;
  /** The comma or stop after it; none is known where the sentence ends. */
  stop?: string;
}

/** What a paper says, without what only its layout adds: headers, footers, page numbers and the numbers of its clauses. */
export interface PaperWords {
  text: string;
  words: PaperWord[];
  /** By the index of its first word, where each sentence begins and the clause number printed before it. */
  starts: Map<number, { at: number; no: string }>;
  /** The clause numbers and list letters left out before a word. */
  labels: Map<number, PaperWord[]>;
  lines: { at: number; no: number; page: number }[];
}

/* Header and footer text is looked for within this many words of a page's edge. */
const EDGE_WORDS = 90;
const HAN_KANA = "ぁ-ヺー-ヿ㐀-鿿々〆";
const HANGUL = "가-힯";
/* No \P inside brackets: Hermes takes it for every character. */
const PART = `(?:(?![${HAN_KANA}${HANGUL}])\\p{L}|[\\p{N}\\p{M}])+`;
const EAST_CLAUSE = "第\\s?[\\d０-９一二三四五六七八九十百〇零]+\\s?[条條款項项号號章節节]|제\\s?\\d+\\s?[조항호장]";
/* "1 250 euros": French and others part thousands with a space. Without the money word it can be two columns of a table. */
const THOUSANDS = "(?<![\\p{L}\\p{N}.,])[1-9]\\d{0,2}(?:(?:[\\u00a0\\u202f]\\d{3})+(?:,\\d{1,2})?(?![\\p{L}\\p{N}])|(?: \\d{3})+(?:,\\d{1,2})?(?=\\s?(?:\\p{Sc}|euros?|EUR|CHF|francs?)))";
const WORD = new RegExp(
  [
    /* Most words of most papers, found without trying all the others first. */
    "[A-Za-z]+(?=\\s|[,.:;)]\\s|$)",
    EAST_CLAUSE,
    THOUSANDS,
    "\\d+(?:\\.\\d+)*(?:\\([a-z\\d]{1,4}\\))+",
    "(?<![\\p{L}\\p{N}])\\((?:[a-z]|[ivx]+)\\)",
    `[${HAN_KANA}${HANGUL}]`,
    `${PART}(?:(?:[,'’/\\u00ad‐‑-]|(?<=\\p{L})\\.(?=\\p{L})|(?<=\\p{N})[.:：](?=\\p{N}))${PART})*%?`,
    "[™\\p{Sc}%‰<>≤≥±=+☐☑☒✓✔✗✘]",
  ].join("|"),
  "gu",
);

export const CLAUSE_WORD =
  /^(?:[ld]')?(?:§|clauses?|sections?|subsections?|articles?|paragraphs?|subparagraphs?|ziffern?|artikeln?|absatz|absätze|abs|art|klauseln?|alinéas?|paragraphes?|cl[aá]usulas?|art[ií]culos?|secci[oó]n(?:es)?|apartados?|p[aá]rrafos?|artigos?|seç(?:ão|ões)|par[aá]grafos?|al[ií]neas?)$/u;
const AND = /^(?:and|or|to|und|oder|bis|et|ou|à|y|o|e|a)$/u;
const CLAUSE_NUMBER = /^\d{1,3}(?:\.\d{1,3})*(?:\([a-z\d]{1,4}\))*$/u;

/* "第5条に定める" points at a clause, "第5条（賃料）" is one. */
const EAST_LABEL = new RegExp(`(?:${EAST_CLAUSE})(?![にのをはがとでやも之所規约約의에를을은는이가및와과까부]|\\s?[第제])`, "uy");
/* "24. Dezember" and "3 Monate" open a sentence the way a clause number does. */
const NUMBER_LABEL =
  /((?:[Cc]lause|CLAUSE|[Ss]ection|SECTION|[Aa]rticle|ARTICLE|Ziffer|Artikel|ARTIKEL|[Cc]l[aá]usula|CL[AÁ]USULA|[Aa]rt[ií]culo|ART[IÍ]CULO|[Aa]rtigo|ARTIGO|Art\.|§)\s*)?(\d{1,3}(?:\.\d{1,3})*)(?:[.)]*[ºª]?[.)]*)(?=\s*[・:：–—-]?\s*(?:$|[\p{Lu}\p{Lo}\p{Pi}\p{Ps}"'¿¡]))(?!\s*(?:Abs|Satz|Nr|Tage?n?\b|Woche|Monat|Jahr|Stunde|Euro\b|EUR\b|USD\b|GBP\b|Prozent|Jan|Feb|Mär|Apr|Mai\b|Jun|Jul|Aug|Sep|Okt|Nov|Dez))/uy;
const ITEM_LABEL = /\((?:[a-z]|[ivx]+|\d{1,2})\)|[a-z]\)|[IVX]{2,5}\.(?=\s)|[①-⑳]/uy;
const LETTER_LABEL = /^\s*([A-Za-z])\.\s+\S/u;
const LIST_ITEM = /(?<=[.;]\s?)\s(?=\((?:[a-z]|[ivx]+|\d{1,2})\)\s)/u;
/* A form prints its numbered rows without a stop, and reading joins them. */
const INLINE_NUMBER = /(?<=\s)\d{1,3}(?:\.\d{1,3})*\.?(?=\s+[\p{Lu}"“(])/gu;
const BULLETS = /[\s•▪■●○◦·*–—-]*/uy;

const ENDED = /[.!?;:…。！？；：][\p{Pe}\p{Pf}"']*$/u;
/* A line that stops on one of these goes on in the next one, whatever that begins with. */
const GOES_ON =
  /(?:[,、，(-]|(?:^|\s)(?:and|or|to|by|of|the|a|an|in|on|under|with|from|see|than|per|clauses?|sections?|articles?|und|oder|der|die|das|des|dem|den|von|zu|mit|et|ou|de|du|la|le|les|à|y|o|el|los|e|do|da))$/iu;
const PAGE_WORD = /^(?:page|seite|página|pág|p|s|第|頁|页|ページ|쪽|페이지)$/iu;

/* A page number printed in a row of its own, wherever a later conversion put it. */
const FOLIO = /^\s*(?:(?:page|seite|página|pág\.?|p\.|s\.)\s?\d{1,3}(?:\s?(?:\/|of|von|de|sur)\s?\d{1,3})?|[-–—]\s?\d{1,3}\s?[-–—]|第?\s?\d{1,3}\s?[頁页ページ쪽]+)\s*$/iu;
const INLINE_FOLIO = /(?<=^|\s)(?:[-–—]\d{1,3}[-–—]|(?:Page|PAGE|Seite|Página|Pág\.)\s\d{1,3}\s(?:of|OF|von|de|sur)\s\d{1,3})(?=\s|$)/gu;

const keyOf = (word: string): string => {
  if (/^[A-Za-z]+$/.test(word)) return word.toLowerCase();
  const key = word.normalize("NFKC").toLowerCase().replace(/\u00ad/gu, "").replace(/’/gu, "'").replace(/[‐-―]/gu, "-");
  return /^[第제\d]/u.test(key) ? key.replace(/\s/gu, "") : key;
};

/** "well-known", "wellknown" and "well known" are one word to a reader; "2-3" and "23" are not. */
export const letters = (words: readonly PaperWord[], from: number, to: number): string => {
  let out = "";
  for (let i = from; i < to; i++) out += words[i]!.key;
  return out.replace(/-(?!\d)|(?<!\d)-/gu, "").replace(/(?<=\p{L})[.'](?=\p{L})/gu, "");
};

/** How many words at the start (or the end) of each page are a header or a footer: they come back on most pages, and only the page number in them moves on. */
function edges(pages: readonly { text: string; words: PaperWord[] }[], end: boolean): number[] {
  const most = Math.max(2, Math.ceil(pages.length * 0.6));
  /* A row of its own is plain to see; a header run into the text has to stand on most pages. */
  const need = Math.min(most, Math.max(3, Math.ceil(pages.length * 0.3)));
  const rows = pages.map((p) => (end ? p.words.slice(-EDGE_WORDS).reverse() : p.words.slice(0, EDGE_WORDS)));
  const numbered = (word: PaperWord, page: number) => (/^\d{1,4}$/u.test(word.key) ? `#${Number(word.key) - page}` : null);
  const drop = pages.map(() => 0);
  let alive = rows.map((_, page) => page);
  let prefix = rows.map(() => "");
  let sequence = rows.map(() => false);
  /** What stands in the row so far: a page number, or this much text. */
  const said = rows.map(() => 0);
  for (let i = 0; i < EDGE_WORDS && alive.length >= need; i++) {
    const count = new Map<string, number>();
    const options = (page: number) => {
      const word = rows[page]![i];
      return word ? [word.key, numbered(word, page)].filter((k) => k !== null).map((k) => `${prefix[page]!} ${k}`) : [];
    };
    for (const page of alive) for (const k of options(page)) count.set(k, (count.get(k) ?? 0) + 1);
    const next = [...prefix];
    const seq = [...sequence];
    alive = alive.filter((page) => {
      const [same, moved] = options(page);
      const best = moved !== undefined && (count.get(moved) ?? 0) >= need ? moved : same !== undefined && (count.get(same) ?? 0) >= need ? same : null;
      if (best === null) return false;
      next[page] = best;
      if (best === moved) seq[page] = true;
      const { text } = pages[page]!;
      const word = rows[page]![i]!;
      const beyond = rows[page]![i + 1];
      const whole = !beyond || (end ? text.slice(beyond.to, word.from) : text.slice(word.to, beyond.from)).includes("\n");
      if (whole || ((said[page]! >= 3 || seq[page]) && count.get(best)! >= most)) drop[page] = i + 1;
      /* Every page of a Korean contract can end in the same few syllables. */
      said[page] = whole ? 0 : said[page]! + (CJK.test(word.key) ? 0.3 : 1);
      if (whole) seq[page] = false;
      return true;
    });
    prefix = next;
    sequence = seq;
  }
  return drop;
}

/** Which pages begin (or end) with a number that goes up by one with every page. */
function pageTurns(edge: readonly (string | undefined)[]): boolean[] {
  const step = edge.map((key, page) => (key && /^\d{1,3}$/u.test(key) ? Number(key) - page : null));
  return step.map((s) => s !== null && step.filter((other) => other === s).length >= 3);
}

/** "Page 3", "3 / 7", "- 3 -" and "第3頁" alone in the first or last row of a page. */
function pageNumber(row: readonly string[], alone: boolean): boolean {
  const said = row.filter((k) => PAGE_WORD.test(k)).length;
  const numbers = row.filter((k) => /^\d{1,3}(?:\/\d{1,3})?$/u.test(k)).length;
  const rest = row.length - said - numbers;
  return numbers > 0 && numbers <= 2 && rest <= (said ? 1 : 0) && (said > 0 || (!alone && (numbers === 1 ? row.length === 1 : true)));
}

const wordsIn = (text: string): PaperWord[] => {
  const out: PaperWord[] = [];
  for (const m of text.matchAll(WORD)) out.push({ key: keyOf(m[0]), from: m.index, to: m.index + m[0].length });
  return out;
};

interface Plain {
  text: string;
  words: PaperWord[];
  paragraphs: { at: number; page: number }[];
  lines: PaperWords["lines"];
}

/** The printed lines as one text without what only the page adds. */
function* plain(lines: readonly TranscriptLine[]): Generator<void, Plain> {
  interface Page {
    page: number;
    text: string;
    lines: { at: number; no: number }[];
    words: PaperWord[];
  }
  const pages: Page[] = [];
  for (const paragraph of paperText(lines)) {
    if (FOLIO.test(paragraph.lines.map((l) => l.text).join(" "))) continue;
    let page = pages[pages.length - 1];
    if (page?.page !== paragraph.page) pages.push((page = { page: paragraph.page, text: "", lines: [], words: [] }));
    let text = "";
    if (page.text) page.text += "\n";
    for (const line of paragraph.lines) {
      const said = line.text.replace(INLINE_FOLIO, "").trim();
      const joined = joinText(text, said);
      page.lines.push({ at: page.text.length + joined.length - said.length, no: line.no });
      text = joined;
    }
    page.text += text;
  }
  for (const page of pages) {
    page.words = wordsIn(page.text);
    yield;
  }
  const heads = edges(pages, false);
  const feet = edges(pages, true);
  const out: Plain = { text: "", words: [], paragraphs: [], lines: [] };
  const turns = [false, true].map((end) => pageTurns(pages.map((p, i) => p.words[end ? p.words.length - 1 - feet[i]! : heads[i]!]?.key)));
  for (const [i, page] of pages.entries()) {
    const { words } = page;
    let first = heads[i]!;
    let last = words.length - feet[i]!;
    if (first < last && turns[1]![i]) last -= PAGE_WORD.test(words[last - 2]?.key ?? "") ? 2 : 1;
    if (first < last && turns[0]![i]) first++;
    /* The page number can stand beside a header that changes, or on the only page. */
    for (const end of [false, true]) {
      if (first >= last) break;
      const edge = end ? words[last - 1]! : words[first]!;
      const from = Math.max(first ? words[first - 1]!.to : 0, page.text.lastIndexOf("\n", edge.from) + 1);
      const stop = page.text.indexOf("\n", edge.to);
      const row = words.slice(first, last).filter((w) => w.from >= from && (stop < 0 || w.to <= stop));
      if (row.length > 5 || !pageNumber(row.map((w) => w.key), pages.length === 1)) continue;
      if (end) last -= row.length;
      else first += row.length;
    }
    if (first >= last) continue;
    const lead = first ? words[first - 1]!.to + /^[^\p{L}\p{N}\p{Ps}\p{Pi}"'§]*/u.exec(page.text.slice(words[first - 1]!.to))![0].length : 0;
    const upTo = last < words.length ? lead + page.text.slice(lead, words[last]!.from).replace(/[\s|·•(\p{Pd}/]*$/u, "").length : page.text.length;
    const base = out.text ? out.text.length + 1 : 0;
    for (const [n, line] of page.lines.entries()) {
      const until = page.lines[n + 1]?.at ?? page.text.length;
      if (until > lead && line.at < upTo) out.lines.push({ at: base + Math.max(0, line.at - lead), no: line.no, page: page.page });
    }
    for (const word of words.slice(first, last)) {
      word.from += base - lead;
      word.to += base - lead;
      out.words.push(word);
    }
    const kept = page.text.slice(lead, upTo);
    let at = base;
    for (const paragraph of kept.split("\n")) {
      if (paragraph.trim()) out.paragraphs.push({ at, page: page.page });
      at += paragraph.length + 1;
    }
    out.text = out.text ? `${out.text}\n${kept}` : kept;
  }
  return out;
}

export function* readWords(lines: readonly TranscriptLine[]): Generator<void, PaperWords> {
  const { text, words: all, paragraphs, lines: places } = yield* plain(lines);

  /* Numbers count as clause numbers only while they run on; any other number is something the paper says. */
  let last: number[] = [];
  const runsOn = (no: number[]): boolean => {
    const step = no.findIndex((x, i) => x !== (last[i] ?? 0));
    const by = step < 0 ? 0 : no[step]! - (last[step] ?? 0);
    const near = no.length > 1 && no[0]! >= (last[0] ?? 0) && no[0]! <= (last[0] ?? 0) + 2;
    return (by >= 1 && by <= 2 && no.slice(step + 1).every((x) => x <= 1)) || no.every((x) => x === 1) || near;
  };
  const stick = (re: RegExp, at: number) => ((re.lastIndex = at), re.exec(text));
  const labelAt = (at: number): { no: string; end: number } | null => {
    if (lettered.has(at)) return { no: "", end: at + 2 };
    const east = stick(EAST_LABEL, at) ?? stick(ITEM_LABEL, at);
    if (east) return { no: keyOf(east[0]), end: at + east[0].length };
    const number = stick(NUMBER_LABEL, at);
    if (!number) return null;
    const no = number[2]!.split(".").map(Number);
    if (!number[1] && !runsOn(no)) {
      if (/[.)]/u.test(number[0].slice(number[2]!.length))) loose.add(at);
      return null;
    }
    last = no;
    return { no: number[2]!, end: at + number[0].length };
  };

  /* "B. Whereas" is a list when an A or a C stands beside it; "B. Smith" is a name. */
  const letterRows = paragraphs.flatMap(({ at }) => {
    const letter = LETTER_LABEL.exec(text.slice(at, at + 12))?.[1];
    return letter ? [{ at, code: letter.charCodeAt(0) }] : [];
  });
  const lettered = new Set(letterRows.filter((r, i) => letterRows[i - 1]?.code === r.code - 1 || letterRows[i + 1]?.code === r.code + 1).map((r) => r.at));
  const loose = new Set<number>();
  const begins: { at: number; no: string; body: number }[] = [];
  const begin = (at: number, needsLabel = false) => {
    const from = at + stick(BULLETS, at)![0].length;
    const label = labelAt(from);
    if (label || !needsLabel) begins.push({ at: from, no: label?.no ?? "", body: label?.end ?? from });
  };
  for (const [i, { at, page }] of paragraphs.entries()) {
    const paragraph = text.slice(at, paragraphs[i + 1]?.at ?? text.length).trimEnd();
    const before = text.slice(Math.max(0, at - 40), at).trimEnd();
    const samePage = i > 0 && paragraphs[i - 1]!.page === page;
    if (!i || ENDED.test(before)) begin(at);
    else if (!GOES_ON.test(before)) begin(at, /^\P{L}*\p{Ll}/u.test(paragraph) || (!samePage && CJK.test(paragraph)));

    const cuts = new Map<number, boolean>();
    for (const m of paragraph.matchAll(INLINE_NUMBER)) {
      const word = /(\S+)\s+$/u.exec(paragraph.slice(Math.max(0, m.index - 40), m.index))?.[1] ?? "";
      if (m[0].includes(".") && !CLAUSE_WORD.test(word.toLowerCase()) && !/[,(]$/u.test(word)) cuts.set(at + m.index, true);
    }
    for (const end of [SENTENCE_END, LIST_ITEM]) {
      let from = at;
      for (const part of paragraph.split(end)) {
        const start = text.indexOf(part, from);
        if (start > at) cuts.set(start, false);
        from = start + part.length;
      }
    }
    for (const [cut, needsLabel] of [...cuts].sort((x, y) => x[0] - y[0])) begin(cut, needsLabel);
    yield;
  }

  const words: PaperWord[] = [];
  const starts: PaperWords["starts"] = new Map();
  const labels: PaperWords["labels"] = new Map();
  const leave = (label: PaperWord) => labels.set(words.length, [...(labels.get(words.length) ?? []), label]);
  let next = 0;
  for (const [b, { at, no, body }] of begins.entries()) {
    if (b % 20 === 19) yield;
    const stop = begins[b + 1]?.at ?? text.length;
    while (next < all.length && all[next]!.from < body) leave(all[next++]!);
    /* A number alone in its row belongs to the sentence under it. */
    const first = words.length;
    const above = starts.get(first);
    starts.set(first, { at: above?.at ?? at, no: no || (above?.no ?? "") });
    let refs = false;
    for (; next < all.length && all[next]!.from < stop; next++) {
      const word = all[next]!;
      const previous = words.length > first ? words[words.length - 1]! : null;
      const gap = previous ? text.slice(previous.to, word.from) : "";
      const named = gap.includes("§") || CLAUSE_WORD.test(previous?.key ?? "");
      const item = /^\(.*\)$/u.test(word.key);
      const listed = !previous || /[;:,.]/u.test(gap) || (AND.test(previous.key) && /[;,.]\s*$/u.test(text.slice(Math.max(0, previous.from - 3), previous.from)));
      if (loose.has(word.from)) word.loose = true;
      if ((item && !refs && !named && listed) || (/^\d{1,2}$/u.test(word.key) && text[word.to] === ")" && !/\([^)]*$/u.test(text.slice(Math.max(0, word.from - 60), word.from)))) {
        leave(word);
        continue;
      }
      const east = word.key.length > 2 && /^[第제]/u.test(word.key);
      const points: boolean = east || (CLAUSE_NUMBER.test(word.key) && (named || (!previous && text.slice(Math.max(0, word.from - 2), word.from).includes("§")) || (refs && /^[\s,]*$/u.test(gap))));
      if (points) word.ref = word.key;
      refs = points || (refs && (AND.test(word.key) || item));
      words.push(word);
    }
  }
  for (const [i, word] of words.entries()) {
    const following = words[i + 1];
    if (!following || starts.has(i + 1)) continue;
    const gap = text.slice(word.to, following.from);
    word.stop = gap === " " ? "" : gap.normalize("NFKC").replace(/、/gu, ",").replace(/。/gu, ".").replace(/[^,;:.]/gu, "");
  }
  return { text, words, starts, labels, lines: places };
}

const LABEL_SHAPE = /^(?:\d{1,3}(?:\.\d{1,3})*|\([a-z\d]{1,4}\))$/u;
const shapeOf = (key: string): string => key.replace(/\d+/gu, "0").replace(/[a-z]+/gu, "a");

const isBare = (w: PaperWord): boolean => /^\d{1,3}$/u.test(w.key);
const isTurn = (row: readonly PaperWord[]): boolean => row.some(isBare) && row.every((w, i) => isBare(w) || (PAGE_WORD.test(w.key) && !!row[i + 1] && isBare(row[i + 1]!)));

/** What one paper shows as a clause number is one in the other paper too, however its rows were joined. `to` is kept in step. */
export function settleLabels(A: PaperWords, B: PaperWords, to: Int32Array): Int32Array {
  const dropA = new Set<number>();
  const dropB = new Set<number>();
  const settle = (r: PaperWords, [from, end]: [number, number], other: PaperWords, [low, high]: [number, number], drop: Set<number>) => {
    if (from === end) return;
    if (low === high && r.words.slice(from, end).every((w) => w.loose)) for (let i = from; i < end; i++) drop.add(i);
    const free: PaperWord[] = [];
    for (let k = low; k <= high; k++) free.push(...(other.labels.get(k) ?? []));
    for (let i = from; i < end && free.length; i++) {
      const { key } = r.words[i]!;
      const label = LABEL_SHAPE.test(key) && /[.(]/u.test(key) && !CLAUSE_WORD.test(r.words[i - 1]?.key ?? "");
      const at = free.findIndex((l) => l.key === key || (label && shapeOf(l.key) === shapeOf(key)));
      if (at < 0) continue;
      free.splice(0, at + 1);
      drop.add(i);
    }
  };
  const turns = new Set<PaperWord>();
  const lone: { drop: Set<number>; from: number; end: number }[] = [];
  for (let i = 0, j = 0; i < A.words.length || j < B.words.length; i++, j++) {
    const [i0, j0] = [i, j];
    while (i < A.words.length && to[i] === NONE) i++;
    j = i < A.words.length ? to[i]! : B.words.length;
    if (j0 === j && isTurn(A.words.slice(i0, i))) lone.push({ drop: dropA, from: i0, end: i });
    if (i0 === i && isTurn(B.words.slice(j0, j))) lone.push({ drop: dropB, from: j0, end: j });
    settle(A, [i0, i], B, [j0, j], dropA);
    settle(B, [j0, j], A, [i0, i], dropB);
  }
  /* Bare numbers only one paper has, each a little higher than the one before, are the page numbers of an older print. */
  for (const [r, drop] of [[A, dropA], [B, dropB]] as const) {
    let run: number[] = [];
    const close = () => {
      if (run.length >= 3)
        for (const i of run)
          for (const k of PAGE_WORD.test(r.words[i - 1]?.key ?? "") ? [i - 1, i] : [i]) {
            drop.add(k);
            turns.add(r.words[k]!);
          }
      run = [];
    };
    for (const at of lone.filter((l) => l.drop === drop).flatMap(({ from, end }) => Array.from({ length: end - from }, (_, k) => from + k)).filter((i) => isBare(r.words[i]!))) {
      const step = run.length ? Number(r.words[at]!.key) - Number(r.words[run[run.length - 1]!]!.key) : 0;
      if (step < 0 || step > 4) close();
      run.push(at);
    }
    close();
  }
  if (!dropA.size && !dropB.size) return to;
  const [nowA, nowB] = [without(A, dropA, turns), without(B, dropB, turns)];
  const out = new Int32Array(A.words.length).fill(NONE);
  for (let i = 0; i < to.length; i++) if (to[i] !== NONE) out[nowA[i]!] = nowB[to[i]!]!;
  return out;
}

/** Takes words out and says where each of the others went. A clause number begins a sentence, a page number falls into one. */
function without(r: PaperWords, drop: ReadonlySet<number>, turns: ReadonlySet<PaperWord>): Int32Array {
  const now = new Int32Array(r.words.length + 1);
  const words: PaperWord[] = [];
  const labels: PaperWords["labels"] = new Map();
  const starts: PaperWords["starts"] = new Map();
  for (let i = 0; i <= r.words.length; i++) {
    const at = (now[i] = words.length);
    const left = [...(labels.get(at) ?? []), ...(r.labels.get(i) ?? [])];
    const word = r.words[i];
    const start = r.starts.get(i);
    const inside = word && turns.has(word) && /^[^\p{L}]*\p{Ll}/u.test(r.text.slice(word.to));
    if (start && !inside) starts.set(at, { at: starts.get(at)?.at ?? start.at, no: start.no || (starts.get(at)?.no ?? "") });
    if (word && drop.has(i)) {
      left.push(word);
      if (!starts.has(at) && !turns.has(word)) starts.set(at, { at: word.from, no: word.key });
    } else if (word) words.push(word);
    if (left.length) labels.set(at, left);
  }
  Object.assign(r, { words, labels, starts });
  return now;
}
