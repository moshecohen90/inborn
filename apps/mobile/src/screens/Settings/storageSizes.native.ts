import { Directory, File, Paths } from "expo-file-system";
import * as SQLite from "expo-sqlite";
import { DB_NAME } from "../../storage/schema";
import { storedBytes } from "../../documents/files";

export interface StorageSizes {
  chats: number | null;
  documents: number | null;
  models: number | null;
  memory: number;
  reports: number;
}

const sizeOf = (f: File) => (f.exists ? (f.size ?? 0) : 0);

function ggufBytes(dir: Directory): number {
  if (!dir.exists) return 0;
  let n = 0;
  for (const e of dir.list()) if (e instanceof File && /\.gguf$/i.test(e.name)) n += e.size ?? 0;
  return n;
}

export async function storageSizes(): Promise<StorageSizes> {
  const dbDir = new Directory(SQLite.defaultDatabaseDirectory);
  const chats = sizeOf(new File(dbDir, DB_NAME)) + sizeOf(new File(dbDir, `${DB_NAME}-wal`));
  const models = ggufBytes(new Directory(Paths.document)) + ggufBytes(new Directory(Paths.document, "models"));
  return { chats, documents: storedBytes(), models, memory: 0, reports: 0 };
}
