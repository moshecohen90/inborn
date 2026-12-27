import { Directory, File, Paths } from "expo-file-system";
import type { RepairOutcome, SqlDriver, SqlValue } from "@inborn/core";
import type * as SQLite from "expo-sqlite";

/** A WAL database is three files; moving the main one without its journal loses the last commits. */
const PARTS = ["", "-wal", "-shm"] as const;
const QUARANTINE = ".corrupt-";

/* expo-sqlite keeps every database under this one directory (it creates it on first open). */
const sqliteDir = (): Directory => new Directory(Paths.document, "SQLite");

const partsOf = (name: string): File[] => PARTS.map((suffix) => new File(sqliteDir(), `${name}${suffix}`));

/* A crash between "put aside" and "marked in the new database" would make every recording look like a leftover. */
const repairMark = (name: string): File => new File(sqliteDir(), `${name}.repairing`);

export function markRepair(name: string, outcome: RepairOutcome): void {
  try {
    repairMark(name).write(JSON.stringify(outcome));
  } catch (e: unknown) {
    console.warn("[storage] repair mark not written", e);
  }
}

export function pendingRepair(name: string): RepairOutcome | null {
  const mark = repairMark(name);
  if (!mark.exists) return null;
  try {
    return JSON.parse(mark.textSync()) as RepairOutcome;
  } catch {
    return { kind: "started-fresh", copied: 0, lost: 0, quarantined: "" };
  }
}

export function clearRepair(name: string): void {
  try {
    const mark = repairMark(name);
    if (mark.exists) mark.delete();
  } catch (e: unknown) {
    console.warn("[storage] repair mark not cleared", e);
  }
}

export function deleteDatabaseFiles(name: string): void {
  for (const file of partsOf(name)) {
    try {
      if (file.exists) file.delete();
    } catch {
      /* held open by the OS; the next attempt overwrites it */
    }
  }
}

/**
 * Moves a damaged database aside instead of deleting it: chats live in this file and nowhere else, so a file the
 * app cannot read today is still the user's only copy. Returns the name it was kept under, or "" when it could not
 * be moved; then nothing was touched.
 */
export function quarantineDatabase(name: string, at: number = Date.now()): string {
  const dir = sqliteDir();
  const kept = `${name}${QUARANTINE}${new Date(at).toISOString().replace(/[:.]/g, "-")}`;
  const [main, ...journal] = partsOf(name);
  try {
    if (!main!.exists) return "";
    main!.moveSync(new File(dir, kept));
  } catch {
    return "";
  }
  for (const [i, file] of journal.entries()) {
    try {
      if (file.exists) file.moveSync(new File(dir, `${kept}${PARTS[i + 1]}`));
    } catch {
      /* SQLite drops a journal that belongs to no database */
    }
  }
  /* One kept file at a time, so a repeating fault cannot fill the disk; the older one goes only once this one is safe. */
  try {
    for (const entry of dir.list()) if (entry.name.startsWith(`${name}${QUARANTINE}`) && !entry.name.startsWith(kept)) entry.delete();
  } catch {
    /* an older one that cannot be removed only takes room */
  }
  return kept;
}

/** Renames a rebuilt database onto the name the app opens. */
export function promoteDatabase(from: string, to: string): void {
  deleteDatabaseFiles(to);
  const dir = sqliteDir();
  for (const [i, file] of partsOf(from).entries()) {
    try {
      if (file.exists) file.moveSync(new File(dir, `${to}${PARTS[i]}`));
    } catch {
      /* the main file is what matters; a missing -wal only costs the checkpointed tail */
    }
  }
}

/** The core salvage speaks this driver; so do the document index and the desktop store. */
export function sqlDriverOf(db: SQLite.SQLiteDatabase): SqlDriver {
  return {
    exec: (sql) => db.execAsync(sql),
    run: async (sql, params = []) => void (await db.runAsync(sql, params as SqlValue[])),
    all: <T,>(sql: string, params: SqlValue[] = []) => db.getAllAsync<T>(sql, params),
    /* One connection on purpose: withExclusiveTransactionAsync opens a second one that never gets the SQLCipher key. */
    batch: (statements) =>
      db.withTransactionAsync(async () => {
        for (const s of statements) await db.runAsync(s.sql, (s.params ?? []) as SqlValue[]);
      }),
  };
}
