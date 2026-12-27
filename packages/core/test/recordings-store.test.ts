import { beforeAll, describe, expect, it } from "vitest";
import initSqlJs, { type Database } from "sql.js";
import { RECORDINGS_SCHEMA_SQL, RECORDING_TABLES, SqlRecordingStore, salvage, type NewRecording, type RecordingPaper, type SqlDriver, type SqlValue, type TranscriptLine } from "../src";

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
  folder: null,
});
const paper = (id: string, recordingId: string, firstPage: number): RecordingPaper => ({ id, recordingId, kind: "photo", name: "Quote", file: `${id}.jpg`, firstPage, pages: 1, addedAt: 3 });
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
    expect(await store.get("a")).toEqual({ ...recording("a", 1), stage: "transcribing", durationMs: 61_000, audio: null, notesMs: null, openTasks: 0, formDue: null, forms: [] });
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
    await store.editLine("a", 1, "Doctor Cohen.", "text", 77);
    expect(await store.lines("a")).toEqual([{ ...line(1, "Doctor Cohen."), edited: true }]);
    expect((await store.get("a"))!.correctedAt).toBe(77);
    await store.putDraft("a", { parts: [{ topic: "s", items: [] }], coveredMs: 5000 });
    expect((await store.draft("a"))!.parts).toHaveLength(1);
    const items = [{ id: "i1", kind: "task" as const, text: "Book it", lines: [1] }];
    await store.putNotes({ recordingId: "a", items, modelId: "fast", createdAt: 9, coveredMs: 5000 });
    expect(await store.draft("a")).toBeNull();
    expect(await store.get("a")).toMatchObject({ notesMs: 5000, openTasks: 1 });
    await store.putItems("a", [{ ...items[0]!, done: true }]);
    expect((await store.get("a"))!.openTasks).toBe(0);
    expect((await store.notes("a"))!.items[0]).toMatchObject({ done: true, lines: [1] });
    await store.putDraft("a", { parts: [{ topic: "s", items: [] }], coveredMs: 5000 });
    await store.renewNotes("a");
    expect([(await store.notes("a"))!.modelId, (await store.get("a"))!.notesMs, await store.draft("a")]).toEqual(["fast", 0, null]);
    await store.putItems("a", [{ ...items[0]!, gone: true }]);
    expect((await store.get("a"))!.openTasks).toBe(0);
  });

  it("never writes over a correction", async () => {
    const { store } = await open();
    await store.add({ ...recording("a", 1), origin: "dictation" });
    await store.commitLines("a", [line(1, "um the tenant paid"), line(2, "Ten, no, five hundred.")], 5000, "en");
    await store.editLine("a", 1, "The tenant paid on time.", "clean");
    await store.putClean("a", [{ no: 1, text: "The tenant paid." }, { no: 2, text: "Five hundred.", check: true }]);
    expect(await store.lines("a")).toEqual([{ ...line(1, "um the tenant paid"), clean: "The tenant paid on time.", edited: true }, { ...line(2, "Ten, no, five hundred."), clean: "Five hundred.", check: true }]);
    await store.editLine("a", 2, "500 euros.", "clean");
    expect((await store.lines("a"))[1]).toEqual({ ...line(2, "Ten, no, five hundred."), clean: "500 euros.", edited: true });
    expect((await store.search(["500", "euros"])).map((h) => h.line!.no)).toEqual([2]);
  });

  it("becomes a dictation or a conversation without losing what was put right by hand", async () => {
    const { store } = await open();
    await store.add(recording("a", 1));
    await store.commitLines("a", [line(1, "um the tenant paid"), line(2, "Fine.")], 5000, "en");
    await store.putNotes({ recordingId: "a", items: [], modelId: "writer", coveredMs: 5000, createdAt: 1 });
    await store.putForm({ recordingId: "a", form: "client", items: [{ id: "x", section: "next", text: "Paid.", lines: [1] }], modelId: "writer", coveredMs: 5000, createdAt: 1 });
    await store.retake("a", "dictation");
    expect(await store.get("a")).toMatchObject({ origin: "dictation", notesMs: null, formDue: "client" });
    expect(await store.notes("a")).toBeNull();
    await store.putClean("a", [{ no: 1, text: "The tenant paid.", check: true }, { no: 2, text: "Fine." }]);
    await store.editLine("a", 1, "The tenant paid in May.", "clean");
    await store.retake("a", "mic");
    expect(await store.lines("a")).toEqual([{ ...line(1, "The tenant paid in May."), edited: true }, line(2, "Fine.")]);
    expect([await store.forms("a"), (await store.get("a"))!.formDue]).toEqual([[], null]);
  });

  it("keeps a sentence put right in the transcript when the recording becomes a conversation", async () => {
    const { store } = await open();
    await store.add(recording("a", 1));
    await store.commitLines("a", [line(1, "Take 15 milligrams.")], 5000, "en");
    await store.editLine("a", 1, "Take 50 milligrams.", "text");
    await store.retake("a", "mic");
    expect(await store.lines("a")).toEqual([{ ...line(1, "Take 50 milligrams."), edited: true }]);
  });

  it("keeps a sentence put right before the recording was called a dictation, and no cleaning touches it", async () => {
    const { store } = await open();
    await store.add(recording("a", 1));
    await store.commitLines("a", [line(1, "Take 15 milligrams."), line(2, "Um, at night.")], 5000, "en");
    await store.editLine("a", 1, "Take 50 milligrams.", "text");
    await store.retake("a", "dictation");
    await store.putClean("a", [{ no: 1, text: "Take 15 milligrams." }, { no: 2, text: "At night." }]);
    expect(await store.lines("a")).toEqual([{ ...line(1, "Take 50 milligrams."), clean: "Take 50 milligrams.", edited: true }, { ...line(2, "Um, at night."), clean: "At night." }]);
  });

  it("keeps the forms of a recording in the order they were asked for, writes the last one asked for first, and asks again after a new transcript", async () => {
    const { store } = await open();
    await store.add({ ...recording("a", 1), origin: "dictation" });
    const asked = { recordingId: "a", items: [], modelId: null, coveredMs: 0 };
    await store.putForm({ ...asked, form: "visit", createdAt: 1 });
    expect(await store.get("a")).toMatchObject({ formDue: null, forms: [] });
    await store.commitLines("a", [line(1, "Knee pain."), line(2, "Rest.")], 5000, "en");
    expect(await store.get("a")).toMatchObject({ formDue: "visit", forms: [] });
    const visit = { ...asked, form: "visit" as const, createdAt: 1, modelId: "writer", coveredMs: 5000, items: [{ id: "x", section: "plan", text: "", lines: [2] }] };
    await store.putForm(visit);
    await store.putForm({ ...asked, form: "referral", createdAt: 2 });
    expect(await store.get("a")).toMatchObject({ formDue: "referral", forms: ["visit"] });
    expect(await store.forms("a")).toEqual([visit, { ...asked, form: "referral", createdAt: 2 }]);
    await store.putForm({ ...asked, form: "client", createdAt: 3 });
    expect(await store.get("a")).toMatchObject({ formDue: "client", forms: ["visit"] });
    await store.dropForm("a", "client");
    await store.putForm({ ...asked, form: "referral", createdAt: 2, coveredMs: 5000, modelId: "writer" });
    expect(await store.get("a")).toMatchObject({ formDue: null, forms: ["visit", "referral"] });
    await store.clearLines("a", "de");
    expect(await store.get("a")).toMatchObject({ stage: "transcribing", language: "de", transcribedMs: 0 });
    await store.dropForm("a", "referral");
    expect(await store.forms("a")).toEqual([{ ...asked, form: "visit", createdAt: 1 }]);
    await store.remove("a");
    expect(await store.forms("a")).toEqual([]);
  });

  it("finds a line by all its words, treats % as a character, and removes everything of a recording", async () => {
    const { store, driver } = await open();
    await store.add(recording("a", 1, "Roof repair"));
    await store.add(recording("b", 2));
    await store.commitLines("a", [line(1, "The roof costs 50% more."), line(2, "Fine.")], 3000, "en");
    await store.commitLines("b", [line(1, "Costs of the new Roof.")], 3000, "en");
    await store.addPages("a", { papers: [paper("p", "a", 1)], lines: [], durationMs: 5000, bytes: 0 });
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

  it("takes in the pages of a paper whole or not at all", async () => {
    const { store } = await open();
    const letter: NewRecording = { ...recording("a", 1), origin: "paper", audio: null, stage: "ready", language: "en" };
    await store.addPages("a", { papers: [paper("p", "a", 1)], lines: [line(1, "Dear tenant,")], durationMs: 5000, bytes: 7 }, letter);
    await store.addPages("a", { papers: [paper("q", "a", 2)], lines: [line(2, "Pay by 3 March.")], durationMs: 10_000, bytes: 5 });
    expect(await store.get("a")).toMatchObject({ durationMs: 10_000, transcribedMs: 10_000, sizeBytes: 12 });
    const broken = { ...line(3, ""), text: null as unknown as string };
    await expect(store.addPages("a", { papers: [paper("r", "a", 3)], lines: [broken], durationMs: 15_000, bytes: 1 })).rejects.toThrow();
    await expect(store.addPages("b", { papers: [paper("s", "b", 1)], lines: [broken], durationMs: 5000, bytes: 1 }, { ...letter, id: "b" })).rejects.toThrow();
    expect([(await store.papers("a")).map((p) => p.id), (await store.lines("a")).length, (await store.get("a"))!.durationMs, await store.get("b")]).toEqual([["p", "q"], 2, 10_000, null]);
  });

  it("forgets the parts written from lines that changed, and keeps what was finished", async () => {
    const { store } = await open();
    await store.add(recording("a", 1));
    await store.commitLines("a", [line(1, "Knee pain.")], 5000, "en");
    await store.putNotes({ recordingId: "a", items: [], modelId: "writer", createdAt: 9, coveredMs: 5000 });
    await store.putDraft("a", { parts: [{ topic: "half", items: [] }], coveredMs: 2000 });
    await store.dropDrafts("a");
    expect([await store.draft("a"), (await store.notes("a"))!.modelId]).toEqual([null, "writer"]);
  });

  it("keeps the folder of a client, finds by its name, and renames or empties it at once", async () => {
    const { store } = await open();
    await store.add({ ...recording("a", 1, "First visit"), folder: "Novak" });
    await store.add(recording("b", 2, "Lease"));
    await store.patch("b", { folder: "Novak" });
    expect((await store.search(["novak"])).map((h) => h.recordingId)).toEqual(["b", "a"]);
    expect((await store.search(["novak", "lease"])).map((h) => h.recordingId)).toEqual(["b"]);
    await store.renameFolder("Novak", "Novak v Harbour");
    await store.patch("b", { folder: null });
    expect((await store.list()).map((r) => r.folder)).toEqual([null, "Novak v Harbour"]);
    await store.renameFolder("Novak v Harbour", null);
    expect((await store.get("a"))!.folder).toBeNull();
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
