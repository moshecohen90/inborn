import { isShareHandoffPath } from "@inborn/core";

const FILE_URL = /^(content|file):/i;

/** The share extension's handoff URL carries no route; keep the chat screen up and let useShareTarget read the item. A file's own address is never a route either. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string | null {
  return isShareHandoffPath(path) || FILE_URL.test(path) ? "/" : path;
}
