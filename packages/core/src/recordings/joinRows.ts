/** A piece of text the photo reader found and its box, as shares of the page (0 to 1) measured from the top left. */
export interface TextPiece {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Degrees the photo leans clockwise. The box is then the one on the straight page, around the same centre of the page. */
  lean?: number;
}

/** Running text in two columns has two wide pieces side by side; a table row has a narrow one. */
const WIDE = 0.3;
/** About six degrees: a hand-held photo. Further off, a cell lines up with the row above or below its own. */
const TILT = 0.1;

const apart = (a: TextPiece, b: TextPiece) => a.x + a.width <= b.x || b.x + b.width <= a.x;
const levelOf = (p: TextPiece, tilt: number) => p.y + p.height / 2 - tilt * (p.x + p.width / 2);

/** The most this photo can be tilted: the box of a wide line grows taller with the tilt, and half the smallest box is still letters. */
function mostTilt(pieces: readonly TextPiece[]): number {
  const letters = Math.min(...pieces.map((p) => p.height)) / 2;
  return Math.min(TILT, ...pieces.map((p) => (p.height - letters) / p.width));
}

/** The tilt at which the most pieces stand level with a neighbour. A few thousandths too much, and a dose joins the wrong medicine. */
function tiltOf(pieces: readonly TextPiece[]): number {
  const most = mostTilt(pieces);
  const pairs = pieces.flatMap((a, i) => pieces.slice(i + 1).filter((b) => apart(a, b) && Math.abs(levelOf(a, 0) - levelOf(b, 0)) < TILT).map((b) => [a, b] as const));
  let best = { tilt: 0, score: 0 };
  for (let step = 0; step <= 100; step++) {
    /* From straight outwards, so an even score keeps the smaller tilt. */
    const tilt = (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (TILT / 50);
    if (Math.abs(tilt) > most) break;
    const score = pairs.reduce((sum, [a, b]) => sum + Math.max(0, 1 - Math.abs(levelOf(a, tilt) - levelOf(b, tilt)) / (Math.min(a.height, b.height) / 3)), 0);
    if (score > best.score * 1.02) best = { tilt, score };
  }
  return best.tilt;
}

/** Pieces that stand on one printed line, from the top of the page down. */
export function rowsOf(pieces: readonly TextPiece[]): TextPiece[][] {
  const tilt = tiltOf(pieces);
  const level = (p: TextPiece) => levelOf(p, tilt);
  const rows: TextPiece[][] = [];
  for (const p of [...pieces].sort((a, b) => level(a) - level(b))) {
    const row = rows.slice(-3).find((r) => r.every((o) => apart(o, p)) && r.some((o) => Math.abs(level(o) - level(p)) < Math.min(o.height, p.height) / 2));
    if (row) row.push(p);
    else rows.push([p]);
  }
  const fromRight = pieces.filter((p) => /[֐-ۿ]/u.test(p.text)).length * 2 > pieces.length;
  return rows.map((r) => r.sort((a, b) => (fromRight ? b.x - a.x : a.x - b.x)));
}

/** Shorter lines are a list, and two medicines must never become one sentence. */
const RUNNING = 40;

/** The reader misses the narrow gap after an English "I". */
const GLUED_I = /\bI(?=(?:have|had|am|was|will|would|can|could|should|must|may|did|saw|hope|write|refer|enclose|confirm|understand|explained|advised|look|looked)\b)/g;

/** The photo reader puts blank lines inside a sentence. One goes when the sentence is still open and its next word did not fit the line. */
function mended(text: string): string {
  const lines = text.split("\n");
  const width = Math.max(...lines.map((l) => l.length));
  return lines.reduce((page, line) => {
    const above = page.slice(page.trimEnd().lastIndexOf("\n") + 1).trimEnd();
    const open = /^\p{Ll}/u.test(line) && above.length >= RUNNING && /[\p{L}\p{N},$€£]$/u.test(above) && above.length + 1 + line.split(" ", 1)[0]!.length > width * 0.9;
    return `${open ? page.trimEnd() : page}\n${line}`;
  }).replace(GLUED_I, "I ");
}

/** Beside Korean, Japanese and Chinese print the reader takes a thousands comma for a point. Only money is mended: 3.125 mg is a dose, and a rate ("1ドル=158.325円") has decimals. */
const POINTED_SUM = /(?<![\d.,]|[=＝≈≒][^\n]{0,4}|(?:당|當|当たり|あたり|每|毎|レート|환율|匯率|汇率|單價|単価|단가)[^\n]{0,8})[1-9]\d{0,2}(?:\.\d{3})+(?=\s?[万萬만]?\s?[円元圓塊원엔])/g;
/** 년 after a year comes out as a 4 or a 14, or not at all: "2026411월9일". */
const LOST_YEAR = /(?<!\d)((?:19|20)\d\d)(?:1?4)?\s*((?:1[0-2]|[1-9])월)/g;
/** Beside kana 円 comes out as a 4: "66,0004". No printed sum has four digits after its last comma. */
const LOST_YEN = /(?<![\d.,])([1-9]\d{0,2}(?:,\d{3})+)4(?![\d.,])/g;
/** 日 after a month and its day comes out as another square letter: "10月14晶". */
const LOST_DAY = /((?:1[0-2]|[1-9])月\s?(?:[12]\d|3[01]|[1-9]))\s?[晶曰目]/g;

/** What the photo reader is known to get wrong in print, put right. Never for a text that was typed. */
export const asPrinted = (text: string): string => {
  const mended = text.replace(POINTED_SUM, (sum) => sum.replaceAll(".", ",")).replace(LOST_YEAR, "$1년 $2").replace(LOST_DAY, "$1日");
  return /[\u3041-\u30FF]/.test(text) ? mended.replace(LOST_YEN, "$1円") : mended;
};

/**
 * The text of a photographed page with every table row on one line. Readers hand over a table column by column, and then nobody can
 * tell which dose belongs to which medicine. A page without a table comes back as the reader wrote it (`asRead`), without the blank lines inside a sentence.
 */
export function joinRows(pieces: readonly TextPiece[], asRead = pieces.map((p) => p.text).join("\n")): string {
  const rows = rowsOf(pieces);
  const page = Math.max(...pieces.map((p) => p.x + p.width)) - Math.min(...pieces.map((p) => p.x));
  const shared = rows.filter((r) => r.length > 1);
  const columns = shared.filter((r) => Math.min(...r.map((p) => p.width)) > page * WIDE);
  if (columns.length * 2 >= shared.length) return mended(asRead);
  /* A row of a table is a thought of its own: the blank lines keep paperParagraphs from running it into the next one. */
  return rows.map((r) => (r.length > 1 ? `\n${r.map((p) => p.text).join(" ")}\n` : r[0]!.text)).join("\n");
}
