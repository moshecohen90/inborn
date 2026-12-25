import { Directory, Paths } from "expo-file-system";
import { excludeFromBackup } from "../../modules/vault-native";

/** Everything this app keeps: the encrypted database, imported files, recordings with their papers, models. */
const KEPT = ["SQLite", "documents", "recordings", "models"] as const;

/** At every start, not only when a folder is made: earlier versions left theirs in the backup, and a backup leaves the phone. */
export function keepOutOfBackup(): void {
  for (const name of KEPT) {
    try {
      const dir = new Directory(Paths.document, name);
      if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
      excludeFromBackup(dir.uri);
    } catch (e: unknown) {
      console.warn(`[storage] ${name} stays in the backup`, e);
    }
  }
}
