import { chineseScriptOf } from "@inborn/core";
import data from "./data.json";

const LONGEST = 12;

let tables: { characters: Map<string, string>; words: Map<string, string> } | null = null;

function load(): NonNullable<typeof tables> {
  const characters = new Map<string, string>();
  for (let i = 0; i < data.characters.length; i += 2) characters.set(data.characters[i]!, data.characters[i + 1]!);
  const words = new Map<string, string>();
  for (let i = 0; i < data.guards.length; i += 2) {
    const word = data.guards.slice(i, i + 2);
    words.set(word, [...word].map((c) => characters.get(c) ?? c).join(""));
  }
  for (const pair of data.phrases.split(" ")) words.set(pair.slice(0, pair.length / 2), pair.slice(pair.length / 2));
  return { characters, words };
}

/** The listener writes Chinese in Simplified characters; this is the same text the way Taiwan writes it. Text already in Traditional stays: read as Simplified, 里長 would become 裡長. */
export function toTraditional(text: string): string {
  if (chineseScriptOf(text) === "zh-Hant") return text;
  const { characters, words } = (tables ??= load());
  let out = "";
  for (let i = 0; i < text.length; ) {
    let n = Math.min(LONGEST, text.length - i);
    while (n > 1 && !words.has(text.slice(i, i + n))) n--;
    const piece = text.slice(i, i + n);
    out += n > 1 ? words.get(piece)! : (characters.get(piece) ?? piece);
    i += n;
  }
  return out;
}
