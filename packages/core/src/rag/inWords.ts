import type { Delta, Message } from "../llm/types";

const MARK = /\[\d{1,3}(?:\s*[,\u060C]\s*\d{1,3})*\]/g;
const OPEN_MARK = /\[[\d\s,\u060C]*$/;

const says = (text: string): boolean => /[\p{L}\p{N}]/u.test(text.replace(MARK, "").replace(OPEN_MARK, ""));

/** "[2]" and nothing else: a source is named and no word is said. */
export const isOnlyMarks = (answer: string): boolean => answer.search(MARK) >= 0 && !says(answer);

/** The same question once more, with the one thing the first answer lacked. */
export const askedInWords = (messages: readonly Message[]): Message[] =>
  messages.map((m, i) => (i === messages.length - 1 ? { ...m, content: `${m.content}\n\nWrite the answer in words, as one full sentence.` } : m));

/**
 * The answer about a paper, never as its source mark alone: small models sometimes stop right after "[2]". Marks wait
 * for the first word; when none comes the question is asked once more, and a second answer like it ends with no text.
 */
export async function* inWords(first: AsyncIterable<Delta>, again: () => AsyncIterable<Delta>, stopped: () => boolean): AsyncGenerator<Delta> {
  let stream = first;
  for (let mayRetry = true; ; mayRetry = false) {
    let held: string | null = "";
    let retry = false;
    for await (const d of stream) {
      if (held === null) {
        yield d;
        continue;
      }
      const { text, done, ...rest } = d;
      if (rest.reasoning || rest.toolCall) yield rest;
      held += text ?? "";
      retry = !!done && mayRetry && isOnlyMarks(held) && !stopped();
      if (retry) break;
      if (says(held) || (done && held && !isOnlyMarks(held))) {
        yield { text: held };
        held = null;
      }
      if (done) yield { done };
    }
    if (!retry) {
      if (held && !isOnlyMarks(held)) yield { text: held };
      return;
    }
    stream = again();
  }
}
