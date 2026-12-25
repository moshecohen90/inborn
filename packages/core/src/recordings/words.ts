import { foldDiacritics } from "../rag/text";
import { turnsRound } from "./tidy";
import type { TranscriptLine } from "./types";

/** A name or a term the speech model gets wrong the same way each time, and what the person wants written instead. */
export interface LearnedWord {
  heard: string;
  meant: string;
}

const low = (s: string) => s.normalize("NFC").toLowerCase();
const word = (words: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`, "iu");

/* One wrong swap in these changes a dose, a sum or a date, so they are never learned. One list over all languages. */
const COUNTS = word(
  [
    "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\\p{L}*teen|(?:twen|thir|for|fif|six|seven|eigh|nine)t(?:y|ies)|hundreds?|thousands?|millions?|half|quarters?|once|twice|double|single|first|second|third|(?:four|fif|six|seven|eigh|nin|ten|eleven|twelf|\\p{L}+teen|\\p{L}+tie)th",
    "null|eins?|eine[nmrs]?|zwei|zwo|drei|vier|fünf|sechs|sieben|acht|neun|elf|zwölf|\\p{L}*zehn|\\p{L}*(?:zwan|drei|vier|fünf|sech|sieb|acht|neun)[zß]ig|\\p{L}*(?:hundert|tausend)|halb\\p{L}*|(?:ein|zwei|drei|vier|fünf|sechs)mal",
    "un[oa]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|trece|catorce|quince|dieci\\p{L}+|veint\\p{L}+|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien(?:to)?|\\p{L}*cient[oa]s|quinient[oa]s|mil|mill[oó]n(?:es)?|medi[oa]|mitad|doble",
    "une?|deux|trois|quatre|cinq|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille|demie?|moitié",
    "uma?|dois|duas|três|quatro|sete|oito|nove|dez|doze|treze|dez[ea]\\p{L}+|vinte|trinta|quarenta|cinquenta|sessenta|oitenta|cem|cento|\\p{L}*[cz]ent[oa]s|quinhent[oa]s|milh(?:ão|ões)|mei[oa]|metade|dobro",
  ].join("|"),
);
const UNITS = word("\\p{L}*(?:gramm?e?s?|gram[oa]s?|lit(?:er|re|ro)s?|met(?:er|re|ro)s?|mètres?|grams?)|units?|einheit(?:en)?|unidad(?:es?)?|unités?|percent|prozent|euros?|dollars?|dólar(?:es)?|pounds?|francs?|franken|rea(?:l|is)|pesos?");
/* The two halves of these pairs sound alike and mean the opposite. */
const OPPOSITES = [/^h[iy]per/, /^h[iy]po/, /^inter/, /^intra/, /^increas/, /^decreas/, /^pre/, /^pro/];
const CJK_COUNTS = /[0-9〇一二三四五六七八九十百千万萬億半両年月日曜週時分秒倍円元左右上下前後内外有無无陽陰阳阴増減增减高低不非未沒没일이삼사오육칠팔구십백천만한두세네]/gu;

const HAN = /[㐀-鿿々]/u;
const KATAKANA = /[ァ-ヺー]/u;
const HIRAGANA = /[ぁ-ゖ]/u;
const HANGUL = /[가-힣]/u;
const LATIN = /[\p{L}\p{N}]/u;
/** Scripts written without spaces. */
const UNSPACED = /[ぁ-ヺー㐀-鿿々]/u;
/* Particles that hang on a Korean word and change from sentence to sentence. */
const PARTICLE = /(?:에서|에게|께서|으로|은|는|이|가|을|를|과|와|의|에|로|도|만|님)$/u;

const TOKEN = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

/** The names of the days and the months, from the phone's own calendar. */
function calendar(language: string | null): string[] {
  try {
    const day = new Intl.DateTimeFormat(language ?? "en", { weekday: "long", timeZone: "UTC" });
    const month = new Intl.DateTimeFormat(language ?? "en", { month: "long", timeZone: "UTC" });
    return [...Array.from({ length: 7 }, (_, i) => day.format(Date.UTC(2026, 0, 1 + i))), ...Array.from({ length: 12 }, (_, i) => month.format(Date.UTC(2026, i, 15)))].map(low);
  } catch {
    return [];
  }
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length]!;
}

/* Two spellings of one sound share most of their letters; another word put in its place does not. */
function soundsAlike(a: string, b: string): boolean {
  const [x, y] = [a, b].map((s) => foldDiacritics(low(s)).replace(/[\s'’-]/g, "")) as [string, string];
  return 1 - distance(x, y) / Math.max(x.length, y.length) >= 0.5;
}

const counted = (s: string) => (s.match(CJK_COUNTS) ?? []).sort().join("");

function safe(p: LearnedWord, language: string | null, dates: readonly string[]): boolean {
  const both = [p.heard, p.meant];
  if (low(p.heard) === low(p.meant)) return false;
  if (both.some((s) => /\p{N}/u.test(s) || COUNTS.test(s) || UNITS.test(s) || turnsRound(s, language))) return false;
  if (counted(p.heard) !== counted(p.meant)) return false;
  if (both.some((s) => low(s).split(/[\s-]+/).some((w) => dates.some((d) => (d.length > 3 ? w.startsWith(d) : w === d))))) return false;
  const kind = (s: string) => OPPOSITES.findIndex((o) => o.test(foldDiacritics(low(s))));
  const [a, b] = [kind(p.heard), kind(p.meant)];
  return a === b || a < 0 || b < 0;
}

interface Token {
  text: string;
  at: number;
  end: number;
}

const tokens = (text: string): Token[] => [...text.matchAll(TOKEN)].map((m) => ({ text: m[0], at: m.index, end: m.index + m[0].length }));

/** The words that stand in place of others, with everything around them the same. */
function replaced(before: string, after: string): LearnedWord[] {
  const a = tokens(before);
  const b = tokens(after);
  const same = (i: number, j: number) => low(a[i]!.text) === low(b[j]!.text);
  const longest = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) longest[i]![j] = same(i, j) ? longest[i + 1]![j + 1]! + 1 : Math.max(longest[i + 1]![j]!, longest[i]![j + 1]!);
  const out: LearnedWord[] = [];
  const take = (text: string, words: readonly Token[]) => {
    if (!words.length || words.length > 3) return null;
    const stretch = text.slice(words[0]!.at, words[words.length - 1]!.end);
    /* Words on both sides of a comma are not one term. */
    return /[^\p{L}\p{N}\s'’-]/u.test(stretch) ? null : stretch.replace(/\s+/g, " ");
  };
  for (let i = 0, j = 0; i < a.length || j < b.length; ) {
    if (i < a.length && j < b.length && same(i, j)) {
      i++;
      j++;
      continue;
    }
    const [i0, j0] = [i, j];
    while ((i < a.length || j < b.length) && !(i < a.length && j < b.length && same(i, j))) {
      if (j >= b.length || (i < a.length && longest[i + 1]![j]! >= longest[i]![j + 1]!)) i++;
      else j++;
    }
    const heard = take(before, a.slice(i0, i));
    const meant = take(after, b.slice(j0, j));
    if (heard && meant) out.push({ heard, meant });
  }
  return out;
}

function withoutParticle(p: LearnedWord): LearnedWord {
  const end = PARTICLE.exec(p.heard)?.[0];
  return end && p.meant.endsWith(end) ? { heard: p.heard.slice(0, -end.length), meant: p.meant.slice(0, -end.length) } : p;
}

const scriptOf = (c: string | undefined) => (!c ? null : HIRAGANA.test(c) ? HIRAGANA : KATAKANA.test(c) ? KATAKANA : HAN.test(c) ? HAN : LATIN.test(c) ? LATIN : null);

/** In a text without spaces: the characters that changed, grown to the word they stand in. */
function replacedUnspaced(before: string, after: string): LearnedWord[] {
  const [a, b] = [[...before], [...after]];
  const most = Math.min(a.length, b.length);
  let from = 0;
  while (from < most && a[from] === b[from]) from++;
  let back = 0;
  while (back < most - from && a[a.length - 1 - back] === b[b.length - 1 - back]) back++;
  let [heard, meant] = [a.slice(from, a.length - back), b.slice(from, b.length - back)];
  if (heard.length > 12 || meant.length > 12) return [];
  const script = scriptOf(heard[0] ?? meant[0]);
  if (!script || script === HIRAGANA || [...heard, ...meant].some((c) => scriptOf(c) !== script)) return [];
  let [left, right] = [from, a.length - back];
  while (left > 0 && scriptOf(a[left - 1]) === script) left--;
  while (right < a.length && scriptOf(a[right]) === script) right++;
  /* A long run of Han is several words; there the change has to stand on its own. */
  if (script !== HAN || right - left <= 4) [heard, meant] = [[...a.slice(left, from), ...heard, ...a.slice(a.length - back, right)], [...a.slice(left, from), ...meant, ...a.slice(a.length - back, right)]];
  return [{ heard: heard.join(""), meant: meant.join("") }];
}

const letters = (s: string) => s.replace(/[^\p{L}]/gu, "").length;
const enough = (s: string) => (HAN.test(s) ? letters(s) >= 2 : KATAKANA.test(s) || HANGUL.test(s) ? letters(s) >= 3 : letters(s) >= 4);

/** What a corrected line could teach: a word written otherwise that sounds like the one that was heard. */
export function learnable(before: string, after: string, language: string | null): LearnedWord[] {
  const [was, is] = [before.normalize("NFC"), after.normalize("NFC")];
  const unspaced = UNSPACED.test(was);
  const pairs = unspaced ? replacedUnspaced(was, is) : replaced(was, is).map((p) => (HANGUL.test(p.heard) ? withoutParticle(p) : p));
  if (!pairs.length) return [];
  const dates = calendar(language);
  return pairs.filter((p) => enough(p.heard) && letters(p.meant) >= 2 && (HAN.test(p.heard) || soundsAlike(p.heard, p.meant)) && safe(p, language, dates) && !holds(is, p.heard));
}

/** Where a term stands as a word of its own. Korean endings may follow it, and Han has no edges to look for. */
function finder(term: string, flags: string): RegExp {
  const body = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  if (HAN.test(term)) return new RegExp(body, flags);
  if (KATAKANA.test(term)) return new RegExp(`(?<![ァ-ヺー])${body}(?![ァ-ヺー])`, flags);
  if (HANGUL.test(term)) return new RegExp(`(?<![\\p{L}\\p{N}])${body}`, flags);
  /* A Latin name in a Japanese, Chinese or Korean line has letters of the other script right beside it. */
  return new RegExp(`(?<=^|[^\\p{L}\\p{N}]|[ぁ-ヺー㐀-鿿々가-힣])${body}(?=$|[^\\p{L}\\p{N}]|[ぁ-ヺー㐀-鿿々가-힣])`, flags);
}

const holds = (text: string, term: string) => finder(term, "iu").test(text.normalize("NFC"));

/**
 * The same correction made before in another dictation, and nowhere a line where the heard word was left standing: there it
 * may be a word this person says. Null when it is not worth asking about.
 */
export function worthLearning(pair: LearnedWord, others: readonly TranscriptLine[]): LearnedWord | null {
  if (others.some((l) => holds(l.clean ?? l.text, pair.heard))) return null;
  const again = others.filter((l) => l.edited && l.clean !== undefined && holds(l.text, pair.heard) && holds(l.clean, pair.meant));
  if (!again.length) return null;
  /* A capital that only began a sentence is not part of the word. */
  const small = again.map((l) => finder(pair.meant, "iu").exec(l.clean!.normalize("NFC"))![0]).find((s) => /^\p{Ll}/u.test(s));
  return small && /^\p{Lu}/u.test(pair.meant) ? { ...pair, meant: small.replace(/\s+/g, " ") } : pair;
}

/** The learned words put into what was just heard. */
export function applyWords(text: string, words: readonly LearnedWord[]): string {
  if (!words.length) return text;
  /* Each stretch is written once: what one word became is not heard again by the next. */
  const found = words.flatMap((w) => [...text.matchAll(finder(w.heard, "giu"))].map((m) => ({ at: m.index, end: m.index + m[0].length, was: m[0], meant: w.meant }))).sort((a, b) => a.at - b.at || b.end - a.end);
  let out = "";
  let at = 0;
  for (const f of found) {
    if (f.at < at) continue;
    const begins = f.at === 0 && /^\p{Lu}/u.test(f.was);
    out += text.slice(at, f.at) + (begins ? f.meant.replace(/^\p{Ll}/u, (c) => c.toUpperCase()) : f.meant);
    at = f.end;
  }
  return out + text.slice(at);
}

/** The new word in the list; an older one that says otherwise about either spelling goes. */
export const withWord = (words: readonly LearnedWord[], pair: LearnedWord): LearnedWord[] => {
  const mine = [low(pair.heard), low(pair.meant)];
  return [...words.filter((w) => !mine.includes(low(w.heard)) && low(w.meant) !== mine[0]), pair];
};
