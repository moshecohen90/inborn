import { detectLanguage } from "@inborn/core";

const base = (tag: string): string => tag.toLowerCase().split("-")[0]!;

/** What a picture is first read in: the phone's own two languages and English. More at once is slower and misreads more. */
export function scanLanguages(phone: readonly string[], available: readonly string[]): string[] {
  const known = new Set(available.map(base));
  const own = [...new Set(phone.map(base))].filter((l) => known.has(l)).slice(0, 2);
  return [...new Set([...own, "en"])];
}

/** A page that turns out to be in another language than the phone's is read once more in that one, and the surer reading stays. */
export async function readInItsLanguage<R extends { text: string; confidence?: number }>(read: (languages: string[]) => Promise<R>, first: string[], available: readonly string[]): Promise<R> {
  const reading = await read(first);
  const language = base(detectLanguage(reading.text) ?? "");
  if (!language || first.includes(language) || !available.some((a) => base(a) === language)) return reading;
  const again = await read([...new Set([language, "en"])]);
  return (again.confidence ?? 1) >= (reading.confidence ?? 0) ? again : reading;
}
