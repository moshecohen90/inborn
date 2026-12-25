/** A recording and everything written from it. Times are milliseconds from the start of the audio; for a paper they are places on it (paper.ts). */

/** `dictation` is one person speaking what they want written; `mic` is a conversation the phone listened to. */
export type RecordingOrigin = "mic" | "dictation" | "import" | "sample" | "paper";

/** `recording` survives a crash: a row still in this state at launch is an interrupted recording to repair. */
export type RecordingStage = "recording" | "transcribing" | "ready";

export interface Recording {
  id: string;
  title: string;
  /** `date` titles are replaced by the written one; a title the user typed never is. */
  titleSource: "date" | "written" | "user";
  origin: RecordingOrigin;
  createdAt: number;
  durationMs: number;
  /** File name inside the recordings folder, never a full path: iOS moves the app's container on every update. Null for a paper, and once the user deleted the audio and kept the text. */
  audio: string | null;
  sizeBytes: number;
  stage: RecordingStage;
  /** ISO 639-1; null until heard or chosen. */
  language: string | null;
  /** Audio up to here has been transcribed; a run resumes from it. */
  transcribedMs: number;
  /** Peaks 0..1 for the waveform. */
  peaks: number[];
  /** How far into the audio its notes reach; null while there are none. Read with the row, stored with the notes. */
  notesMs: number | null;
  /** To-dos not ticked yet; read and stored like `notesMs`. */
  openTasks: number;
}

export interface TranscriptLine {
  /** 1-based and stable: notes cite it. */
  no: number;
  startMs: number;
  endMs: number;
  text: string;
  edited?: boolean;
}

export type NoteKind = "point" | "decision" | "task" | "date";

export interface NoteItem {
  id: string;
  kind: NoteKind;
  text: string;
  /** Lines this was taken from, first one first; an item with none is never stored. */
  lines: number[];
  done?: boolean;
}

export interface RecordingNotes {
  recordingId: string;
  summary: string;
  items: NoteItem[];
  modelId: string;
  createdAt: number;
  /** The transcript length these notes were written from; more transcript means they can be refreshed. */
  coveredMs: number;
}

export interface RecordingPaper {
  id: string;
  recordingId: string;
  kind: "photo" | "pdf" | "file";
  name: string;
  /** File name inside the recordings folder. */
  file: string;
  text: string;
  addedAt: number;
}
