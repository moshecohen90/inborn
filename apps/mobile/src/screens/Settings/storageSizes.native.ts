import { Directory, File, Paths } from "expo-file-system";
import { DB_NAME } from "../../storage/schema";
import { storedBytes } from "../../documents/files";

export interface StorageSizes {
  chats: number | null;
  documents: number | null;
  recordings: number | null;
  models: number | null;
}

const sizeOf = (f: File) => (f.exists ? (f.size ?? 0) : 0);

function bytesIn(dir: Directory, counts: (name: string) => boolean): number {
  if (!dir.exists) return 0;
  let n = 0;
  for (const e of dir.list()) if (e instanceof File && counts(e.name)) n += e.size ?? 0;
  return n;
}

export async function storageSizes(): Promise<StorageSizes> {
  const dbDir = new Directory(Paths.document, "SQLite");
  const chats = sizeOf(new File(dbDir, DB_NAME)) + sizeOf(new File(dbDir, `${DB_NAME}-wal`));
  const models = bytesIn(new Directory(Paths.document), (n) => /\.(gguf|litertlm)$/i.test(n)) + bytesIn(new Directory(Paths.document, "models"), (n) => n !== "vault.json");
  const recordings = bytesIn(new Directory(Paths.document, "recordings"), () => true);
  return { chats, documents: storedBytes(), recordings, models };
}
