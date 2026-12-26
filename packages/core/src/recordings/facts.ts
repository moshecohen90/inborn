/** What must never change on the way from what was said to what is written: how much, how many, and "not". */

const word = (words: string, flags = "giu") => new RegExp(`(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`, flags);

/* Words that turn a statement round: one lost or gained is the opposite of what was said. */
const NEGATES: Record<string, RegExp> = {
  en: word("no|not|never|none|nor|neither|without|cannot|\\p{L}+n['’]t"),
  de: word("nicht|nichts|kein(?:e|en|er|em|es)?|nie|niemals|ohne|weder"),
  es: word("no|nunca|sin|ni|ningún|ningun[ao]s?|jamás|tampoco|nada"),
  fr: word("ne|pas|jamais|sans|aucune?|ni|rien|non"),
  pt: word("não|nunca|sem|nem|nenhum(?:a|as)?|nenhuns|jamais|nada"),
  ja: /(?<![少危])な[いくし]|なかっ|ません|無し/gu,
  ko: /안 |않|없|못 ?하|지 ?(?:마|말)|아니(?!,)/gu,
  zh: /[不沒没無无未]/gu,
};

/** How often a text says "not"; in any language while it is not known which one is spoken. */
export function turns(text: string, language: string | null): number {
  const known = NEGATES[(language ?? "").toLowerCase().split("-")[0]!];
  return (known ? [known] : Object.values(NEGATES)).reduce((n, re) => n + (text.match(re)?.length ?? 0), 0);
}

/** Whether a "not", "without" or "never" is among the words. */
export const turnsRound = (text: string, language: string | null): boolean => turns(text, language) > 0;

/** Number words of the languages dictated in, without the ones that are also "a": those come and go with the wording. */
export const NUMBER_WORDS = [
  "two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\\p{L}*teen|(?:twen|thir|for|fif|six|seven|eigh|nine)t(?:y|ies)|hundreds?|thousands?|millions?|half|quarters?|once|twice|double|single|first|second|third|(?:four|fif|six|seven|eigh|nin|ten|eleven|twelf|\\p{L}+teen|\\p{L}+tie)th",
  "null|eins|zwei|zwo|drei|vier|fünf|sechs|sieben|acht|neun|elf|zwölf|\\p{L}*zehn|\\p{L}*(?:zwan|drei|vier|fünf|sech|sieb|acht|neun)[zß]ig|\\p{L}*(?:hundert|tausend)|halb\\p{L}*|(?:ein|zwei|drei|vier|fünf|sechs)mal",
  "dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|trece|catorce|quince|dieci\\p{L}+|veint\\p{L}+|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien(?:to)?|\\p{L}*cient[oa]s|quinient[oa]s|mil|mill[oó]n(?:es)?|medi[oa]|mitad|doble",
  "deux|trois|quatre|cinq|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille|demie?|moitié",
  "dois|duas|três|quatro|sete|oito|nove|dez|doze|treze|dez[ea]\\p{L}+|vinte|trinta|quarenta|cinquenta|sessenta|oitenta|cem|cento|\\p{L}*[cz]ent[oa]s|quinhent[oa]s|milh(?:ão|ões)|mei[oa]|metade|dobro",
].join("|");

const SPOKEN_NUMBERS = word(NUMBER_WORDS);
const HAN_NUMBERS = /[〇一二三四五六七八九十百千万萬億半両兩]{2,}|[二三四五六七八九十百千半両兩]/gu;
/* ".5 mg" is a number too; the comma of "on Monday,5 came" is not part of one. */
const DIGITS = /(?:(?<![^\s(])[.,])?\d+(?:[.,:/]\d+)*/g;

/* "1.250 mg" is one and a quarter to one reader and 1,250 to another: a dose keeps its point as it was written. */
const DOSE = /^\s?(?:(?:[mkcd]?g|mcg|μg|[mcd]?l|mmol|i\.?[eu]|u\.?i)(?![a-zà-ÿ])|(?:mil+i|mi[ck]ro)?gram|units?|unit[ée]|einheit|unidad|ミリ|マイクロ|グラム|単位|밀리|마이크로|그램|단위|[毫微公]?克|毫升|單位|单位)/iu;

/** The numbers written in digits, however they are punctuated: "4,200" and "4.200" are 4200, "2.5" stays apart from "25". */
export function numbersOf(text: string): string[] {
  const all = text.normalize("NFKC");
  return [...all.matchAll(DIGITS)].map((m) => {
    const n = m[0];
    const fraction = /^0?[.,]/.test(n) || (/^\d+[.,]\d{3}$/.test(n) && !n.endsWith("000") && DOSE.test(all.slice(m.index + n.length, m.index + n.length + 12)));
    return fraction ? n.replace(/^[.,]/, "0.") : n.replace(/[.,](?=\d{3}(?!\d))/g, "");
  });
}

/** Every amount in a text, in digits or in words. */
export const amountsOf = (text: string): string[] => [...numbersOf(text), ...(text.toLowerCase().match(SPOKEN_NUMBERS) ?? []), ...(text.match(HAN_NUMBERS) ?? [])];

/** Two sentences that agree on every amount, in the order they were given, and on every "not"; how they are worded is for the caller to judge. */
export const sameFacts = (a: string, b: string, language: string | null = null): boolean => amountsOf(a).join(" ") === amountsOf(b).join(" ") && turns(a, language) === turns(b, language);
