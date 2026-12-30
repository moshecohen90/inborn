import { Directory, Paths } from "expo-file-system";
import { excludeFromBackup, isExcludedFromBackup } from "../../modules/vault-native";

/** Everything this app keeps: the encrypted database, imported files, recordings with their papers, models. */
const KEPT = ["SQLite", "documents", "recordings", "models"] as const;

/** At every start, not only when a folder is made: earlier versions left theirs in the backup, and a backup leaves the phone. */
export function keepOutOfBackup(): void {
  /* The whole folder first: settings and the licence lie loose beside the four. */
  mark(Paths.document);
  for (const name of KEPT) {
    try {
      const dir = new Directory(Paths.document, name);
      if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
      mark(dir);
    } catch (e: unknown) {
      console.warn(`[storage] ${name} stays in the backup`, e);
    }
  }
}

function mark(dir: Directory): void {
  if (!excludeFromBackup(dir.uri)) console.warn(`[storage] ${dir.name} was not marked`);
}

/** What the system answers now for that folder and for each thing in it; null where it has no such mark. */
export function backupMarks(): { name: string; excluded: boolean | null }[] {
  const root = new Directory(Paths.document);
  return [root, ...root.list()].map((e) => ({ name: e.name, excluded: isExcludedFromBackup(e.uri) }));
}
