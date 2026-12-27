import type { SharePayload } from "@inborn/core";
import { hasWords } from "../recordings/readPaper";

const NAME_CHARS = 48;

const plain = (text: string) => text.replace(/[\p{C}\p{P}\p{S}\p{Z}]+/gu, " ").trim();

/** Its first words, whole ones, as a name every file system takes; it becomes the title, so a number in it stays the number it was. */
function named(text: string): string {
  const all = text.replace(/[\p{Cc}\s/\\:*?"<>|]+/gu, " ").trim();
  if (all.length <= NAME_CHARS) return all;
  const cut = all.slice(0, NAME_CHARS + 1);
  const end = cut.lastIndexOf(" ");
  return end > 0 ? cut.slice(0, end) : all.slice(0, NAME_CHARS);
}

/** What was written in the message that brought the files, as a text file of its own. Null when it says nothing the files do not already say. */
export function captionOf(payload: SharePayload): { filename: string; body: string } | null {
  if (payload.kind !== "files" || !payload.text || !hasWords(payload.text)) return null;
  const said = plain(payload.text);
  if (payload.files.some((f) => said === plain(f.name) || said === plain(f.name.replace(/\.[^.]+$/, "")))) return null;
  return { filename: `${named(payload.text)}.txt`, body: payload.text };
}
