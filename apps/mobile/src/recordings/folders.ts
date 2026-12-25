import type { Recording } from "@inborn/core";

/** The folders in use, the one touched last first. They live on the items: one nothing is in is gone. */
export const foldersOf = (recordings: readonly Recording[]): string[] => [...new Set(recordings.flatMap((r) => (r.folder ? [r.folder] : [])))];

const plain = (name: string) => name.normalize("NFKC").trim().toLocaleLowerCase();

/** The folder a typed name means: the one that is there, however it was capitalised, or a new one. */
export const folderNamed = (name: string, folders: readonly string[]): string => folders.find((f) => plain(f) === plain(name)) ?? name.trim();
