import * as SQLite from "expo-sqlite";
import * as SecureStore from "expo-secure-store";
import type { SqlDriver, SqlValue } from "@inborn/core";
import { DB_NAME } from "./schema";
import { SECURE_ITEMS } from "./secureItems";
import { ReopeningHandle } from "./reopen";

/* Same key item as the chat repository (storage/sqliteRepository.ts): documents and recordings live in the same SQLCipher file (spec §5.3). */
const KEY_OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

async function openKeyed(): Promise<SQLite.SQLiteDatabase> {
  const key = await SecureStore.getItemAsync(SECURE_ITEMS.dbKey, KEY_OPTIONS);
  if (!key) throw new Error("chat store not opened yet; its key is missing");
  /* Without useNewConnection Android hands back the chat's cached connection; each owner here gets its own, keyed once. */
  const db = await SQLite.openDatabaseAsync(DB_NAME, { useNewConnection: true });
  await db.execAsync(`PRAGMA key = "x'${key}'";`);
  /* The chat connection writes the answer while a rebuild writes pages (QA F353): wait for its lock instead of failing the page. */
  await db.execAsync("PRAGMA busy_timeout = 5000;");
  await db.getFirstAsync("SELECT count(*) AS n FROM sqlite_master");
  return db;
}

const tagged = async <T,>(sql: string, p: Promise<T>): Promise<T> => {
  try {
    return await p;
  } catch (e: unknown) {
    throw new Error(`${e instanceof Error ? e.message : String(e)} [${sql.slice(0, 48)}]`, { cause: e });
  }
};

/* These connections never reopen underneath themselves; the handle is here for its close gate (QA F18: no close mid-statement). */
const never = () => false;

export interface KeyedDb {
  driver: SqlDriver;
  close(): Promise<void>;
}

/** One more connection to the encrypted database, for a store that shares the file with the chats. */
export async function openKeyedDb(): Promise<KeyedDb> {
  const handle = new ReopeningHandle<SQLite.SQLiteDatabase>(
    await openKeyed(),
    () => Promise.reject(new Error("this connection does not reopen")),
    undefined,
    (dead) => dead.closeAsync(),
  );
  /* Two batches at once would open a transaction inside a transaction. */
  let last: Promise<unknown> = Promise.resolve();
  return {
    driver: {
      exec: (sql) => tagged(sql, handle.run((db) => db.execAsync(sql), never)),
      run: async (sql, params = []) => void (await tagged(sql, handle.run((db) => db.runAsync(sql, params as SqlValue[]), never))),
      all: <T,>(sql: string, params: SqlValue[] = []) => tagged(sql, handle.run((db) => db.getAllAsync<T>(sql, params), never)),
      /* withExclusiveTransactionAsync opens a second native connection that never gets the SQLCipher key; stay on this one. */
      batch: (statements) => {
        const mine = last.then(() =>
          handle.run(
            (db) =>
              db.withTransactionAsync(async () => {
                for (const s of statements) await tagged(s.sql, db.runAsync(s.sql, (s.params ?? []) as SqlValue[]));
              }),
            never,
          ),
        );
        last = mine.catch(() => undefined);
        return mine;
      },
    },
    close: async () => void (await handle.close()),
  };
}
