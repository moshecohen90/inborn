import { kindOf, type DocKind } from "@inborn/core";

/** One dropped path with its first bytes, so the kind is sniffed the same way a picked file is (§8.9, gap 30). */
export interface DroppedEntry {
  path: string;
  head: Uint8Array;
}

export interface DroppedFile {
  path: string;
  name: string;
  kind: DocKind;
}

export interface DropPlan {
  /** Files to import, in the order they were dropped. */
  accept: DroppedFile[];
  /** The names of the files Inborn cannot read. */
  rejected: string[];
}

/** The file name a desktop path ends with; both separators, because a Windows path arrives verbatim. */
export const nameOfPath = (path: string): string => path.split(/[\\/]/).pop() ?? path;

/** Decides a drop before a byte is copied: unsupported files are named rather than silently dropped. */
export function planDrop(entries: readonly DroppedEntry[]): DropPlan {
  const plan: DropPlan = { accept: [], rejected: [] };
  for (const { path, head } of entries) {
    const name = nameOfPath(path);
    /* Same sniff as the attach sheet's picker (office.sniffPicked), so a drop and a pick never disagree about a file. */
    const kind = kindOf(name, head);
    /* Only a desktop window takes drops, and it has no text recognition: a picture would only ever answer "no text" (QA F343). */
    if (kind === "unknown" || kind === "image") plan.rejected.push(name);
    else plan.accept.push({ path, name, kind });
  }
  return plan;
}
