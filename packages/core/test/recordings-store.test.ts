import { beforeAll, describe, expect, it } from "vitest";
import initSqlJs, { type Database } from "sql.js";
import { RECORDINGS_SCHEMA_SQL, RECORDING_TABLES, SqlRecordingStore, salvage, type NewRecording, type SqlDriver, type SqlValue, type TranscriptLine } from "../src";

function driverOf(db: Database): SqlDriver {
  const bind = (p?: SqlValue[]) => (p ?? []) as (string | number | null)[];
  return {
    exec: async (sql) => void db.exec(sql),
    run: async (sql, params) => void db.run(sql, bind(params)),
    all: async <T,>(sql: string, params?: SqlValue[]) => {
      const stmt = db.prepare(sql);
      stmt.bind(bind(params));
      const rows: T[] = [];
      while (stmt.step()) rows.push(stmt.getAsObject() as T);
      stmt.free();
      return rows;
    },
    batch: async (statements) => {
      db.exec("BEGIN");
      try {
        for (const s of statements) db.run(s.sql, bind(s.params));
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

const recording = (id: string, createdAt: number, title = "Thursday 10:30"): NewRecording => ({
  id,
  title,
  titleSource: "date",
  origin: "mic",
  createdAt,
  durationMs: 0,
  audio: `${id}.wav`,
  sizeBytes: 0,
  stage: "recording",
  language: null,
  transcribedMs: 0,
  peaks: [],
});
const line = (no: number, text: string): TranscriptLine => ({ no, startMs: no * 1000, endMs: no * 1000 + 900, text });

let SQL: Awaited<ReturnType<typeof initSqlJs>>;
beforeAll(async () => {
  SQL = await initSqlJs();
});

const open = async () => {
  const driver = driverOf(new SQL.Database());
  return { driver, store: await SqlRecordingStore.open(driver) };
};

describe("SqlRecordingStore", () => {
  it("round-trips a recording, newest first, and patches only what it is given", async () => {
    const { store } = await open();
    await store.add(recording("a", 1));
    await store.add({ ...recording("b", 2), peaks: [0.1, 0.9] });
    await store.patch("a", { stage: "transcribing", durationMs: 61_000, audio: null });
    expect((await store.list()).map((r) => r.id)).toEqual(["b", "a"]);
    expect(await store.get("a")).toEqual({ ...recording("a", 1), stage: "transcribing", durationMs: 61_000, audio: null, notesMs: null, openTasks: 0 });
    expect((await store.get("b"))!.peaks).toEqual([0.1, 0.9]);
    expect(await store.get("none")).toBeNull();
  });

  it("commits lines with how far they reach, or neither", async () => {
    const { store } = await open();
    await store.add(recording("a", 1));
    await store.commitLines("a", [line(1, "One."), line(2, "Two.")], 28_000, "en");
    await store.commitLines("a", [line(3, "Drei.")], 55_000, "de");
    expect(await store.get("a")).toMatchObject({ transcribedMs: 55_000, language: "en" });
    expect(await store.lastLine("a")).toEqual(line(3, "Drei."));
    await expect(store.commitLines("a", [line(4, "Four."), { ...line(5, "x"), text: null as unknown as string }], 80_000, "en")).rejects.toThrow();
    expect(await store.lines("a")).toHaveLength(3);
    expect((await store.get("a"))!.transcribedMs).toBe(55_000);
  });

  it("keeps an edit marked, and drops the draft once the notes are written", async () => {
    const { store } = await open();
    await store.add(recording("a", 1));
    await store.commitLines("a", [line(1, "Doctor Coen.")], 5000, "en");
    await store.editLine("a", 1, "Doctor Cohen.");
    expect(await store.lines("a")).toEqual([{ ...line(1, "Doctor Cohen."), edited: true }]);
    await store.putDraft("a", { parts: [{ summary: "s", items: [] }], coveredMs: 5000 });
    expect((await store.draft("a"))!.parts).toHaveLength(1);
    const items = [{ id: "i1", kind: "task" as const, text: "Book it", lines: [1] }];
    await store.putNotes({ recordingId: "a", summary: "s", items, modelId: "fast", createdAt: 9, coveredMs: 5000 });
    expect(await store.draft("a")).toBeNull();
    expect(await store.get("a")).toMatchObject({ notesMs: 5000, openTasks: 1 });
    await store.putItems("a", [{ ...items[0]!, done: true }]);
    expect((await store.get("a"))!.openTasks).toBe(0);
    expect((await store.notes("a"))!.items[0]).toMatchObject({ done: true, lines: [1] });
    await store.dropNotes("a");
    expect([await store.notes("a"), (await store.get("a"))!.notesMs]).toEqual([null, null]);
  });

  it("finds a line by all its words, treats % as a character, and removes everything of a recording", async () => {
    const { store, driver } = await open();
    await store.add(recording("a", 1, "Roof repair"));
    await store.add(recording("b", 2));
    await store.commitLines("a", [line(1, "The roof costs 50% more."), line(2, "Fine.")], 3000, "en");
    await store.commitLines("b", [line(1, "Costs of the new Roof.")], 3000, "en");
    await store.addPaper({ id: "p", recordingId: "a", kind: "photo", name: "Quote", file: "p.jpg", text: "4,200", addedAt: 3 });
    expect((await store.search(["roof"])).map((h) => [h.recordingId, h.line?.no ?? 0])).toEqual([
      ["a", 0],
      ["b", 1],
      ["a", 1],
    ]);
    expect((await store.search(["costs", "50%"])).map((h) => h.recordingId)).toEqual(["a"]);
    expect(await store.search(["5%"])).toEqual([]);
    expect(await store.search([" "])).toEqual([]);
    await store.putState("gift", "a");
    await store.remove("a");
    expect([await store.state("gift"), await store.state("example")]).toEqual(["a", null]);
    for (const t of RECORDING_TABLES) expect((await driver.all<{ n: number }>(`SELECT count(*) AS n FROM ${t}`))[0]!.n).toBe(["recordings", "recording_lines", "recording_state"].includes(t) ? 1 : 0);
  });

  it("survives a database rebuild", async () => {
    const { store, driver } = await open();
    await store.add(recording("a", 1));
    await store.commitLines("a", [line(1, "Kept.")], 3000, "en");
    const fresh = driverOf(new SQL.Database());
    await fresh.exec(RECORDINGS_SCHEMA_SQL);
    expect(await salvage(driver, fresh, RECORDING_TABLES)).toMatchObject({ copied: 2, lost: 0 });
    expect(await (await SqlRecordingStore.open(fresh)).lines("a")).toEqual([line(1, "Kept.")]);
  });
});
