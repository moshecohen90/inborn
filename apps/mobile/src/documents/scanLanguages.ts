import { detectLanguage } from "@inborn/core";

const base = (tag: string): string => tag.toLowerCase().split("-")[0]!;

/** Letters that come out as nonsense, with no language in them, when a picture is read in Latin ones. */
const OWN_LETTERS = ["ja", "ko", "zh", "he"];
/** Under this a page may be in other letters than it was read in; a clean print reads at 0.85 and more. */
const UNSURE = 0.7;
const SURE = 0.8;
/** Under this the words are guesses: handwriting reads at 0.4, the worst readable fax at 0.54. */
const READABLE = 0.5;
/** Fewer than this are specks on an empty page, not letters read wrongly. */
const A_FEW = 20;

/** What a picture is first read in: the reader's own two languages and English. More at once is slower and misreads more. */
export function scanLanguages(own: readonly string[], available: readonly string[]): string[] {
  const known = new Set(available.map(base));
  const first = [...new Set(own.map(base))].filter((l) => known.has(l)).slice(0, 2);
  return [...new Set([...first, "en"])];
}

type Reading = { text: string; confidence?: number };

const languageIn = (reading: Reading): string => base(detectLanguage(reading.text) ?? "");

/** A page that turns out to be in another language is read once more in that one, and one in no language at all in the other letters we have. A Chinese page passes for unsure Japanese, and the other way round. */
export async function readInItsLanguage<R extends Reading>(read: (languages: string[]) => Promise<R>, first: string[], available: readonly string[]): Promise<R> {
  const reading = await read(first);
  const others = [...new Set(available.map(base))].filter((l) => !first.includes(l));
  const language = languageIn(reading);
  if (language && !(OWN_LETTERS.includes(language) && (reading.confidence ?? 1) < UNSURE)) {
    if (!others.includes(language)) return reading;
    const again = await read([...new Set([language, "en"])]);
    return (again.confidence ?? 1) >= (reading.confidence ?? 0) ? again : reading;
  }
  let best = reading;
  if ((reading.text.match(/\p{L}/gu)?.length ?? 0) < A_FEW) return best;
  for (const letters of OWN_LETTERS.filter((l) => others.includes(l))) {
    if ((best.confidence ?? 1) >= (best === reading ? UNSURE : SURE)) break;
    const again = await read([letters, "en"]);
    if (languageIn(again) === letters && (again.confidence ?? 1) > (best.confidence ?? 0)) best = again;
  }
  return best;
}

/** False for a page whose words are guesses, such as handwriting: showing them would pass nonsense off as the paper. */
export const isReadable = (reading: Reading): boolean => (reading.confidence ?? 1) >= READABLE;
