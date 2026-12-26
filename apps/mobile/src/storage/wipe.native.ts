import * as SQLite from "expo-sqlite";
import * as SecureStore from "expo-secure-store";
import { Directory, File, Paths } from "expo-file-system";
import { keepOnWipe } from "@inborn/core";
import { DB_NAME } from "./schema";
import { wipeSecureItems } from "./secureItems";
import { closeRagStore } from "../documents/db";
import { clearShareInbox } from "../../modules/share-target";

export interface WipeOptions {
  /** Also delete model files the user imported or the dev path pushed (Play-delivered packs belong to Play). */
  models: boolean;
}

export interface WipeReport {
  deletedFiles: number;
  keptModels: number;
}

/** Emergency wipe (spec §5.7): encrypted DB, every Keychain item (key, passcode) and every file in the app's documents; no recovery. */
export async function wipe(opts: WipeOptions): Promise<WipeReport> {
  const report: WipeReport = { deletedFiles: 0, keptModels: 0 };
  /* The index's own connection to this file: while it is open expo-sqlite refuses the delete below (F419). */
  await closeRagStore();
  await SQLite.deleteDatabaseAsync(DB_NAME).catch(() => undefined);
  await wipeSecureItems((item) => SecureStore.deleteItemAsync(item, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }));
  await clearShareInbox().catch((e: unknown) => console.warn("[wipe] shared files", e));
  for (const dir of [new Directory(Paths.document), new Directory(Paths.cache)]) {
    if (!dir.exists) continue;
    for (const entry of dir.list()) {
      /* The vault directory (shards, companions, vault.json) counts as models too, not only a top-level .gguf (QA F2). */
      if (keepOnWipe({ name: entry.name, directory: entry instanceof Directory }, !opts.models)) {
        report.keptModels++;
        continue;
      }
      // The SQLite directory holds the database we just deleted plus its WAL/SHM; nothing else lives there.
      try {
        if (entry instanceof File) entry.delete();
        else if (entry instanceof Directory) entry.delete();
        report.deletedFiles++;
      } catch {
        /* a file held open by the OS; the next launch retries nothing, it is already unreadable without the key */
      }
    }
  }
  return report;
}
