/** Consecutive words a sentence must repeat from the instructions to count as narrating them. */
export const ECHO_WORDS = 5;

/** Sentences as the stream releases them; a run this long with no end is judged as one. */
export const SENTENCE_HOLD = 240;
const SENTENCE_END = /[.!?。！？؟](?=\s|$)|\n/;

/** The text up to and including its first sentence end, or null while that sentence is still being written. */
export function firstSentence(text: string, final = false): string | null {
  const m = SENTENCE_END.exec(text);
  if (m && text.slice(0, m.index + 1).trim()) {
    const end = m.index + m[0].length;
    const space = /^\s*/.exec(text.slice(end))![0].length;
    return text.slice(0, end + space);
  }
  return final || text.length >= SENTENCE_HOLD ? text : null;
}
