import { keepOutOfBackup } from "./backup";
import { SqliteChatRepository } from "./sqliteRepository";
import type { PersistentStorage } from "./types";

export async function openPersistentStorage(): Promise<PersistentStorage> {
  keepOutOfBackup();
  return { repository: await SqliteChatRepository.open(), kind: "sqlcipher" };
}
