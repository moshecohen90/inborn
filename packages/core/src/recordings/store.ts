import type { SqlDriver, SqlValue } from "../rag/sql";
import type { NotesPart } from "./notes";
import type { CleanLine } from "./tidy";
import type { FormId, FormItem, NoteItem, Recording, RecordingForm, RecordingNotes, RecordingPaper, TranscriptLine } from "./types";

/** Lives in the same encrypted file as the chats, applied at open like the document tables. */
export const RECORDINGS_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS recordings (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  title_source TEXT NOT NULL,
  origin TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  audio TEXT,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  stage TEXT NOT NULL,
  language TEXT,
  transcribed_ms INTEGER NOT NULL DEFAULT 0,
  peaks TEXT NOT NULL DEFAULT '[]',
  folder TEXT,
  corrected_at INTEGER,
  language_chosen INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS recordings_order ON recordings (created_at DESC);
CREATE TABLE IF NOT EXISTS recording_lines (
  recording_id TEXT NOT NULL REFERENCES recordings (id) ON DELETE CASCADE,
  no INTEGER NOT NULL,
  start_ms INTEGER NOT NULL,
  end_ms INTEGER NOT NULL,
  text TEXT NOT NULL,
  edited INTEGER NOT NULL DEFAULT 0,
  clean TEXT,
  doubt INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (recording_id, no)
);
CREATE TABLE IF NOT EXISTS recording_notes (
  recording_id TEXT PRIMARY KEY NOT NULL REFERENCES recordings (id) ON DELETE CASCADE,
  summary TEXT NOT NULL,
  items TEXT NOT NULL,
  model_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  covered_ms INTEGER NOT NULL,
  open_tasks INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS recording_drafts (
  recording_id TEXT PRIMARY KEY NOT NULL REFERENCES recordings (id) ON DELETE CASCADE,
  parts TEXT NOT NULL,
  covered_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS recording_forms (
  recording_id TEXT NOT NULL REFERENCES recordings (id) ON DELETE CASCADE,
  form TEXT NOT NULL,
  items TEXT NOT NULL,
  model_id TEXT,
  created_at INTEGER NOT NULL,
  covered_ms INTEGER NOT NULL,
  written_at INTEGER,
  parts TEXT,
  PRIMARY KEY (recording_id, form)
);
CREATE TABLE IF NOT EXISTS recording_papers (
  id TEXT PRIMARY KEY NOT NULL,
  recording_id TEXT NOT NULL REFERENCES recordings (id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  file TEXT NOT NULL,
  first_page INTEGER NOT NULL,
  pages INTEGER NOT NULL,
  added_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS recording_papers_by_recording ON recording_papers (recording_id, added_at);
CREATE TABLE IF NOT EXISTS recording_state (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
`;

/** For the database repair: parents before the rows that point at them. */
export const RECORDING_TABLES = ["recordings", "recording_lines", "recording_notes", "recording_drafts", "recording_forms", "recording_papers", "recording_state"] as const;
const OWNED = ["recording_lines", "recording_notes", "recording_drafts", "recording_forms", "recording_papers"] as const;

/** Facts that outlive the recording they are about. `gift`: the one Free writes out whole. `example`: the example was put in the list once. `words`: what the person taught Inborn to write. `repaired`: the database was rebuilt, so files without a row are taken back in and not swept. `asked`: ids whose notes somebody asked for. */
export type RecordingStateKey = "gift" | "example" | "words" | "repaired" | "asked";

/** Parts of the notes written before an interruption. */
export interface NotesDraft {
  parts: NotesPart[];
  coveredMs: number;
}

export interface RecordingHit {
  recordingId: string;
  /** Null when only the title matched. */
  line: TranscriptLine | null;
}

export type NewRecording = Omit<Recording, "notesMs" | "openTasks" | "formDue" | "forms" | "correctedAt" | "languageChosen">;
export type RecordingPatch = Partial<Omit<NewRecording, "id" | "origin" | "createdAt">>;

export interface RecordingStore {
  list(): Promise<Recording[]>;
  get(id: string): Promise<Recording | null>;
  add(recording: NewRecording): Promise<void>;
  patch(id: string, patch: RecordingPatch): Promise<void>;
  remove(id: string): Promise<void>;
  lines(id: string): Promise<TranscriptLine[]>;
  lastLine(id: string): Promise<TranscriptLine | null>;
  /** The new lines and how far they reach, together: after a crash the next run neither repeats nor skips a slice. */
  commitLines(id: string, lines: readonly TranscriptLine[], transcribedMs: number, language: string | null): Promise<void>;
  /** Back to the start, to be written out again in this language; `chosen`: another one was heard before. */
  clearLines(id: string, language: string | null, chosen?: boolean): Promise<void>;
  /** One person's dictation after all, or a conversation after all: what was written from it goes, and what was put right by hand stays. */
  retake(id: string, origin: "dictation" | "mic"): Promise<void>;
  /** By hand. In a dictation `clean` is what the person corrects; `text` stays what was heard. */
  editLine(id: string, no: number, text: string, column?: "text" | "clean", at?: number): Promise<void>;
  /** The clean text the worker made; a line somebody corrected meanwhile keeps its correction. */
  putClean(id: string, lines: readonly CleanLine[]): Promise<void>;
  notes(id: string): Promise<RecordingNotes | null>;
  putNotes(notes: RecordingNotes): Promise<void>;
  putItems(id: string, items: readonly NoteItem[]): Promise<void>;
  /** The notes stay readable until the new ones take their place. */
  renewNotes(id: string): Promise<void>;
  /** Parts written from lines that have changed since. */
  dropDrafts(id: string): Promise<void>;
  draft(id: string): Promise<NotesDraft | null>;
  putDraft(id: string, draft: NotesDraft): Promise<void>;
  forms(id: string): Promise<RecordingForm[]>;
  putForm(form: RecordingForm): Promise<void>;
  dropForm(id: string, form: FormId): Promise<void>;
  papers(id: string): Promise<RecordingPaper[]>;
  /** The pages, their text and the new length together: after a failure none of it is there. `fresh`: the item itself, when these are its first pages. */
  addPages(id: string, add: { papers: readonly RecordingPaper[]; lines: readonly TranscriptLine[]; durationMs: number; bytes: number }, fresh?: NewRecording): Promise<void>;
  /** Null takes everything out of it. */
  renameFolder(from: string, to: string | null): Promise<void>;
  search(terms: readonly string[], limit?: number): Promise<RecordingHit[]>;
  state(key: RecordingStateKey): Promise<string | null>;
  putState(key: RecordingStateKey, value: string): Promise<void>;
}

type RecordingRow = {
  id: string;
  title: string;
  title_source: Recording["titleSource"];
  origin: Recording["origin"];
  created_at: number;
  duration_ms: number;
  audio: string | null;
  size_bytes: number;
  stage: Recording["stage"];
  language: string | null;
  transcribed_ms: number;
  peaks: string;
  folder: string | null;
  corrected_at: number | null;
  language_chosen: number;
  notes_ms: number | null;
  open_tasks: number | null;
  form_due: FormId | null;
  forms: string | null;
};
type LineRow = { recording_id: string; no: number; start_ms: number; end_ms: number; text: string; edited: number; clean: string | null; doubt: number };
type FormRow = { recording_id: string; form: FormId; items: string; model_id: string | null; created_at: number; covered_ms: number; written_at: number | null; parts: string | null };
type NotesRow = { recording_id: string; summary: string; items: string; model_id: string; created_at: number; covered_ms: number };
type PaperRow = { id: string; recording_id: string; kind: RecordingPaper["kind"]; name: string; file: string; first_page: number; pages: number; added_at: number };

const toRecording = (r: RecordingRow): Recording => ({
  id: r.id,
  title: r.title,
  titleSource: r.title_source,
  origin: r.origin,
  createdAt: r.created_at,
  durationMs: r.duration_ms,
  audio: r.audio,
  sizeBytes: r.size_bytes,
  stage: r.stage,
  language: r.language,
  transcribedMs: r.transcribed_ms,
  peaks: JSON.parse(r.peaks) as number[],
  notesMs: r.notes_ms,
  openTasks: r.open_tasks ?? 0,
  formDue: r.form_due,
  forms: r.forms ? (r.forms.split(",") as FormId[]) : [],
  folder: r.folder,
  ...(r.corrected_at ? { correctedAt: r.corrected_at } : {}),
  ...(r.language_chosen ? { languageChosen: true as const } : {}),
});

const toLine = (r: LineRow): TranscriptLine => ({
  no: r.no,
  startMs: r.start_ms,
  endMs: r.end_ms,
  text: r.text,
  ...(r.clean === null ? {} : { clean: r.clean }),
  ...(r.doubt ? { check: true as const } : {}),
  ...(r.edited ? { edited: true } : {}),
});

const COLUMNS: Record<keyof RecordingPatch, string> = {
  title: "title",
  titleSource: "title_source",
  durationMs: "duration_ms",
  audio: "audio",
  sizeBytes: "size_bytes",
  stage: "stage",
  language: "language",
  transcribedMs: "transcribed_ms",
  peaks: "peaks",
  folder: "folder",
};

const SELECT_RECORDING = `SELECT r.*, n.covered_ms AS notes_ms, n.open_tasks,
  (SELECT f.form FROM recording_forms f WHERE f.recording_id = r.id AND f.covered_ms < r.transcribed_ms ORDER BY f.created_at, f.form LIMIT 1) AS form_due,
  (SELECT group_concat(w.form) FROM (SELECT f.recording_id, f.form FROM recording_forms f WHERE f.covered_ms > 0 ORDER BY f.created_at, f.form) w WHERE w.recording_id = r.id) AS forms
  FROM recordings r LEFT JOIN recording_notes n ON n.recording_id = r.id`;

const INSERT_LINE = "INSERT OR REPLACE INTO recording_lines (recording_id, no, start_ms, end_ms, text, edited, clean, doubt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)";

const insertLine = (id: string, l: TranscriptLine) => ({ sql: INSERT_LINE, params: [id, l.no, l.startMs, l.endMs, l.text, l.edited ? 1 : 0, l.clean ?? null, l.check ? 1 : 0] as SqlValue[] });

const insertRecording = (r: NewRecording) => ({
  sql: "INSERT INTO recordings (id, title, title_source, origin, created_at, duration_ms, audio, size_bytes, stage, language, transcribed_ms, peaks, folder) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  params: [r.id, r.title, r.titleSource, r.origin, r.createdAt, r.durationMs, r.audio, r.sizeBytes, r.stage, r.language, r.transcribedMs, JSON.stringify(r.peaks), r.folder] as SqlValue[],
});

const insertPaper = (p: RecordingPaper) => ({
  sql: "INSERT OR REPLACE INTO recording_papers (id, recording_id, kind, name, file, first_page, pages, added_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  params: [p.id, p.recordingId, p.kind, p.name, p.file, p.firstPage, p.pages, p.addedAt] as SqlValue[],
});

const openTasks = (items: readonly NoteItem[]) => items.filter((i) => i.kind === "task" && !i.done && !i.gone).length;

const escapeLike = (term: string) => term.replace(/[\\%_]/g, (c) => `\\${c}`);

export class SqlRecordingStore implements RecordingStore {
  private constructor(private readonly db: SqlDriver) {}

  static async open(db: SqlDriver): Promise<SqlRecordingStore> {
    await db.exec(RECORDINGS_SCHEMA_SQL);
    return new SqlRecordingStore(db);
  }

  async list(): Promise<Recording[]> {
    return (await this.db.all<RecordingRow>(`${SELECT_RECORDING} ORDER BY r.created_at DESC, r.id`)).map(toRecording);
  }

  async get(id: string): Promise<Recording | null> {
    const r = (await this.db.all<RecordingRow>(`${SELECT_RECORDING} WHERE r.id = ?`, [id]))[0];
    return r ? toRecording(r) : null;
  }

  async add(r: NewRecording): Promise<void> {
    const { sql, params } = insertRecording(r);
    await this.db.run(sql, params);
  }

  async patch(id: string, patch: RecordingPatch): Promise<void> {
    const keys = (Object.keys(patch) as (keyof RecordingPatch)[]).filter((k) => patch[k] !== undefined);
    if (!keys.length) return;
    const value = (k: keyof RecordingPatch): SqlValue => (k === "peaks" ? JSON.stringify(patch.peaks) : (patch[k] as SqlValue));
    await this.db.run(`UPDATE recordings SET ${keys.map((k) => `${COLUMNS[k]} = ?`).join(", ")} WHERE id = ?`, [...keys.map(value), id]);
  }

  /* Explicit deletes rather than relying on foreign_keys being on for this connection. */
  async remove(id: string): Promise<void> {
    await this.db.batch([...OWNED.map((t) => ({ sql: `DELETE FROM ${t} WHERE recording_id = ?`, params: [id] })), { sql: "DELETE FROM recordings WHERE id = ?", params: [id] }]);
  }

  async lines(id: string): Promise<TranscriptLine[]> {
    return (await this.db.all<LineRow>("SELECT * FROM recording_lines WHERE recording_id = ? ORDER BY no", [id])).map(toLine);
  }

  async lastLine(id: string): Promise<TranscriptLine | null> {
    const r = (await this.db.all<LineRow>("SELECT * FROM recording_lines WHERE recording_id = ? ORDER BY no DESC LIMIT 1", [id]))[0];
    return r ? toLine(r) : null;
  }

  async commitLines(id: string, lines: readonly TranscriptLine[], transcribedMs: number, language: string | null): Promise<void> {
    await this.db.batch([
      ...lines.map((l) => insertLine(id, l)),
      { sql: "UPDATE recordings SET transcribed_ms = ?, language = COALESCE(language, ?) WHERE id = ?", params: [transcribedMs, language, id] },
    ]);
  }

  async clearLines(id: string, language: string | null, chosen = false): Promise<void> {
    await this.db.batch([
      { sql: "DELETE FROM recording_lines WHERE recording_id = ?", params: [id] },
      ...this.unwritten(id),
      { sql: "UPDATE recordings SET transcribed_ms = 0, language = ?, language_chosen = ?, stage = 'transcribing', corrected_at = NULL WHERE id = ?", params: [language, chosen ? 1 : 0, id] },
    ]);
  }

  /* What was asked for stays asked for, and is written again. */
  private unwritten = (id: string) => [
    ...["recording_notes", "recording_drafts"].map((t) => ({ sql: `DELETE FROM ${t} WHERE recording_id = ?`, params: [id] })),
    { sql: "UPDATE recording_forms SET items = '[]', parts = NULL, model_id = NULL, covered_ms = 0, written_at = NULL WHERE recording_id = ?", params: [id] },
  ];

  async retake(id: string, origin: "dictation" | "mic"): Promise<void> {
    await this.db.batch([
      ...this.unwritten(id),
      { sql: "UPDATE recording_lines SET text = CASE WHEN edited = 1 AND clean IS NOT NULL THEN clean ELSE text END, clean = NULL, doubt = 0 WHERE recording_id = ?", params: [id] },
      { sql: "UPDATE recordings SET origin = ?, corrected_at = NULL WHERE id = ?", params: [origin, id] },
    ]);
  }

  async editLine(id: string, no: number, text: string, column: "text" | "clean" = "text", at: number = Date.now()): Promise<void> {
    await this.db.batch([
      { sql: `UPDATE recording_lines SET ${column === "clean" ? "clean" : "text"} = ?, doubt = 0, edited = 1 WHERE recording_id = ? AND no = ?`, params: [text, id, no] },
      ...(column === "text" ? [{ sql: "UPDATE recordings SET corrected_at = ? WHERE id = ?", params: [at, id] as SqlValue[] }] : []),
    ]);
  }

  async putClean(id: string, lines: readonly CleanLine[]): Promise<void> {
    await this.db.batch(lines.map((l) => ({ sql: "UPDATE recording_lines SET clean = ?, doubt = ? WHERE recording_id = ? AND no = ? AND edited = 0", params: [l.text, l.check ? 1 : 0, id, l.no] })));
  }

  async forms(id: string): Promise<RecordingForm[]> {
    const rows = await this.db.all<FormRow>("SELECT * FROM recording_forms WHERE recording_id = ? ORDER BY created_at, form", [id]);
    return rows.map((r) => ({
      recordingId: r.recording_id,
      form: r.form,
      items: JSON.parse(r.items) as FormItem[],
      modelId: r.model_id,
      createdAt: r.created_at,
      coveredMs: r.covered_ms,
      ...(r.written_at === null ? {} : { writtenAt: r.written_at }),
      ...(r.parts ? { parts: JSON.parse(r.parts) as RecordingForm["parts"] } : {}),
    }));
  }

  async putForm(f: RecordingForm): Promise<void> {
    await this.db.run("INSERT OR REPLACE INTO recording_forms (recording_id, form, items, model_id, created_at, covered_ms, written_at, parts) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [
      f.recordingId,
      f.form,
      JSON.stringify(f.items),
      f.modelId,
      f.createdAt,
      f.coveredMs,
      f.writtenAt ?? null,
      f.parts ? JSON.stringify(f.parts) : null,
    ]);
  }

  async dropForm(id: string, form: FormId): Promise<void> {
    await this.db.run("DELETE FROM recording_forms WHERE recording_id = ? AND form = ?", [id, form]);
  }

  async notes(id: string): Promise<RecordingNotes | null> {
    const r = (await this.db.all<NotesRow>("SELECT * FROM recording_notes WHERE recording_id = ?", [id]))[0];
    return r ? { recordingId: r.recording_id, summary: r.summary, items: JSON.parse(r.items) as NoteItem[], modelId: r.model_id, createdAt: r.created_at, coveredMs: r.covered_ms } : null;
  }

  /** Finished notes replace the draft they were built from. */
  async putNotes(n: RecordingNotes): Promise<void> {
    await this.db.batch([
      {
        sql: "INSERT OR REPLACE INTO recording_notes (recording_id, summary, items, model_id, created_at, covered_ms, open_tasks) VALUES (?, ?, ?, ?, ?, ?, ?)",
        params: [n.recordingId, n.summary, JSON.stringify(n.items), n.modelId, n.createdAt, n.coveredMs, openTasks(n.items)],
      },
      { sql: "DELETE FROM recording_drafts WHERE recording_id = ?", params: [n.recordingId] },
    ]);
  }

  async putItems(id: string, items: readonly NoteItem[]): Promise<void> {
    await this.db.run("UPDATE recording_notes SET items = ?, open_tasks = ? WHERE recording_id = ?", [JSON.stringify(items), openTasks(items), id]);
  }

  async renewNotes(id: string): Promise<void> {
    await this.db.batch([
      { sql: "UPDATE recording_notes SET covered_ms = 0 WHERE recording_id = ?", params: [id] },
      { sql: "DELETE FROM recording_drafts WHERE recording_id = ?", params: [id] },
    ]);
  }

  async dropDrafts(id: string): Promise<void> {
    await this.db.batch([
      { sql: "DELETE FROM recording_drafts WHERE recording_id = ?", params: [id] },
      { sql: "UPDATE recording_forms SET parts = NULL WHERE recording_id = ?", params: [id] },
    ]);
  }

  async draft(id: string): Promise<NotesDraft | null> {
    const r = (await this.db.all<{ parts: string; covered_ms: number }>("SELECT parts, covered_ms FROM recording_drafts WHERE recording_id = ?", [id]))[0];
    return r ? { parts: JSON.parse(r.parts) as NotesPart[], coveredMs: r.covered_ms } : null;
  }

  async putDraft(id: string, d: NotesDraft): Promise<void> {
    await this.db.run("INSERT OR REPLACE INTO recording_drafts (recording_id, parts, covered_ms) VALUES (?, ?, ?)", [id, JSON.stringify(d.parts), d.coveredMs]);
  }

  async state(key: RecordingStateKey): Promise<string | null> {
    return (await this.db.all<{ value: string }>("SELECT value FROM recording_state WHERE key = ?", [key]))[0]?.value ?? null;
  }

  async putState(key: RecordingStateKey, value: string): Promise<void> {
    await this.db.run("INSERT OR REPLACE INTO recording_state (key, value) VALUES (?, ?)", [key, value]);
  }

  async papers(id: string): Promise<RecordingPaper[]> {
    const rows = await this.db.all<PaperRow>("SELECT * FROM recording_papers WHERE recording_id = ? ORDER BY added_at, first_page, id", [id]);
    return rows.map((r) => ({ id: r.id, recordingId: r.recording_id, kind: r.kind, name: r.name, file: r.file, firstPage: r.first_page, pages: r.pages, addedAt: r.added_at }));
  }

  async addPages(id: string, add: { papers: readonly RecordingPaper[]; lines: readonly TranscriptLine[]; durationMs: number; bytes: number }, fresh?: NewRecording): Promise<void> {
    await this.db.batch([
      ...(fresh ? [insertRecording(fresh)] : []),
      ...add.papers.map(insertPaper),
      ...add.lines.map((l) => insertLine(id, l)),
      { sql: "UPDATE recordings SET transcribed_ms = ?, duration_ms = ?, size_bytes = size_bytes + ? WHERE id = ?", params: [add.durationMs, add.durationMs, add.bytes, id] },
    ]);
  }

  async renameFolder(from: string, to: string | null): Promise<void> {
    await this.db.run("UPDATE recordings SET folder = ? WHERE folder = ?", [to, from]);
  }

  /** Recordings whose title and folder or a single line hold every term, newest first; a title match comes with no line. */
  async search(terms: readonly string[], limit = 60): Promise<RecordingHit[]> {
    const wanted = terms.map((t) => t.trim()).filter(Boolean);
    if (!wanted.length) return [];
    const like = wanted.map((t) => `%${escapeLike(t)}%`);
    const all = (column: string) => wanted.map(() => `${column} LIKE ? ESCAPE '\\'`).join(" AND ");
    const [titles, lines] = await Promise.all([
      this.db.all<{ id: string }>(`SELECT id FROM recordings WHERE ${all("(title || ' ' || coalesce(folder, ''))")} ORDER BY created_at DESC LIMIT ?`, [...like, limit]),
      this.db.all<LineRow>(`SELECT l.* FROM recording_lines l JOIN recordings r ON r.id = l.recording_id WHERE ${all("(l.text || ' ' || coalesce(l.clean, ''))")} ORDER BY r.created_at DESC, l.no LIMIT ?`, [...like, limit]),
    ]);
    return [...titles.map((r) => ({ recordingId: r.id, line: null })), ...lines.map((r) => ({ recordingId: r.recording_id, line: toLine(r) }))].slice(0, limit);
  }
}
