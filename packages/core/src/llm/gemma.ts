import { prefillText } from "../chat/continuation";
import type { ContinueFrom, Message } from "./types";

/** What the model reads as a control sign: `<|turn>`, `<turn|>`, `<|think|>`, `<bos>`. Ordinary HTML is none. */
const CONTROL = /<(?=\|[^<>\n]{1,24}>|[^<>|\n]{1,24}\|>|(?:bos|eos|pad|unk|mask|unused\d+|(?:start|end)_of_\w+)>)/g;

/** Text from outside (a paper, a message) that can neither end its turn nor open another. */
const plain = (text: string): string => text.replace(CONTROL, "< ");

const ROLE: Record<Message["role"], string> = { system: "system", user: "user", assistant: "model", tool: "user" };

/**
 * The turns as Gemma 4's own template writes them, thinking off, for an engine that takes the prompt as text.
 * `open`: the last message goes on later, so its end is left as it is; what is read now is then the start of the whole prompt.
 */
export function gemmaPrompt(messages: readonly Message[], { open = false, from }: { open?: boolean; from?: ContinueFrom } = {}): string {
  const turns = messages.map((m, i) => {
    const start = `<|turn>${ROLE[m.role]}\n`;
    const text = plain(m.content);
    return open && i === messages.length - 1 ? start + text.trimStart() : `${start}${text.trim()}<turn|>\n`;
  });
  return turns.join("") + (open ? "" : `<|turn>model\n${from ? prefillText(from.text) : ""}`);
}

/** What the engine's memory holds after a reply that ended by itself. */
export const afterReply = (prompt: string, reply: string): string => `${prompt}${reply}<turn|>`;

const splitsSign = (text: string, at: number): boolean => {
  const open = text.lastIndexOf("<", at - 1);
  return open >= 0 && at - open < 24 && !text.slice(open, at).includes(">");
};
/* A surrogate pair, a joined emoji, or a letter and its accent. */
const splitsLetter = (text: string, at: number): boolean => /^[\uDC00-\uDFFF\u200D\p{M}]/u.test(text.slice(at, at + 2)) || /[\uD800-\uDBFF\u200D]$/.test(text.slice(at - 1, at));

/**
 * Where to cut `text` so that its first piece has about `size` characters and reads as it would have uncut: before a space
 * or after a line break; in Japanese and Chinese after a sign, or between any two characters.
 */
export function cutAt(text: string, size: number): number {
  if (text.length <= size * 1.25) return text.length;
  const least = Math.max(1, Math.floor(size / 2));
  for (let at = size; at > least; at--) {
    const [before, after] = [text[at - 1]!, text[at]!];
    if ((after === " " && !/\s/.test(before)) || (before === "\n" && after !== "\n")) return at;
  }
  for (let at = size; at > least; at--) if (/[。、，！？；：」]/.test(text[at - 1]!) && !/[。、，！？；：」\s]/.test(text[at]!)) return at;
  for (let at = size; at < text.length; at++) if (!splitsLetter(text, at) && !splitsSign(text, at) && !/\s/.test(text[at]!)) return at;
  return text.length;
}
