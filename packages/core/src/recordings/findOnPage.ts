import { rowsOf, type TextPiece } from "./joinRows";

/** The share of a sentence's words that have to stand together on the page. A photo is never read the same way twice. */
const ENOUGH = 0.6;

const UNIT = /[぀-ヿ一-鿿가-힯]|(?:(?![぀-ヿ一-鿿가-힯])[\p{L}\p{M}\p{N}])+/gu;
const unitsOf = (text: string): string[] => text.normalize("NFKC").toLowerCase().match(UNIT) ?? [];

/**
 * Where one line of a page stands on its picture: the pieces it was read from, or none when it cannot be told.
 * `lines` are all the lines of that page, so "1 tablet" in the fourth row is not looked for in the first.
 */
export function findOnPage(lines: readonly string[], index: number, pieces: readonly TextPiece[]): TextPiece[] {
  const wanted = unitsOf(lines[index] ?? "");
  if (!wanted.length || !pieces.length) return [];
  const sizes = lines.map((l) => unitsOf(l).length);
  const upTo = sizes.slice(0, index).reduce((a, b) => a + b, 0);
  const expected = upTo / sizes.reduce((a, b) => a + b, 0);
  const need = new Map<string, number>();
  for (const u of wanted) need.set(u, (need.get(u) ?? 0) + 1);

  let best = { score: 0, found: [] as TextPiece[] };
  /* A row of a table was joined after reading, so its cells are only neighbours in the second order. */
  for (const order of [pieces, rowsOf(pieces).flat()]) {
    const page = order.flatMap((piece) => unitsOf(piece.text).map((unit) => ({ unit, piece })));
    const size = Math.min(wanted.length, page.length);
    const have = new Map<string, number>();
    let shared = 0;
    for (let end = 0; end < page.length; end++) {
      const entering = page[end]!.unit;
      have.set(entering, (have.get(entering) ?? 0) + 1);
      if (have.get(entering)! <= (need.get(entering) ?? 0)) shared++;
      const start = end - size + 1;
      if (start < 0) continue;
      if (shared >= wanted.length * ENOUGH) {
        const ends = (page[start]!.unit === wanted[0] ? 0.5 : 0) + (entering === wanted[wanted.length - 1] ? 0.5 : 0);
        /* Steps of the score are a half; the place on the page only decides between equals. */
        const score = shared + ends - 0.4 * Math.abs(start / page.length - expected);
        if (score > best.score) best = { score, found: [...new Set(page.slice(start, end + 1).filter((p) => need.has(p.unit)).map((p) => p.piece))] };
      }
      const leaving = page[start]!.unit;
      if (have.get(leaving)! <= (need.get(leaving) ?? 0)) shared--;
      have.set(leaving, have.get(leaving)! - 1);
    }
  }
  return best.found;
}
