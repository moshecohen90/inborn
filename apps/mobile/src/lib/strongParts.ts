/** Splits "Tap **Permissions**, then…" into plain and strong pieces: the marked words are the ones to look for on another screen. */
export function strongParts(text: string): { text: string; strong: boolean }[] {
  return text
    .split("**")
    .map((part, i) => ({ text: part, strong: i % 2 === 1 }))
    .filter((p) => p.text);
}
