import { SqlEmbeddingStore, type EmbeddingStore } from "@inborn/core";
import { openKeyedDb, type KeyedDb } from "../storage/keyedDb";

let opened: Promise<{ store: EmbeddingStore; db: KeyedDb }> | null = null;

/** The document index inside the encrypted chat database; falls back to RAM when the key is unavailable. */
export function openRagStore(): Promise<EmbeddingStore> {
  opened ??= openKeyedDb().then(async (db) => ({ store: await SqlEmbeddingStore.open(db.driver), db }));
  return opened.then((o) => o.store);
}

/**
 * Delete everything: the index lets go of the file before it is deleted. Its own keyed connection kept the database
 * open through the wipe, so expo-sqlite refused the delete, and the next open must key the new file (F419).
 */
export async function closeRagStore(): Promise<void> {
  const was = opened;
  opened = null;
  const o = await was?.catch(() => null);
  await o?.db.close();
}

export const ragStoreKind = (): "sqlcipher" | "memory" => "sqlcipher";
