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
  /** A form that was asked for and not written, or written from less of the recording than there is now. */
  formDue: FormId | null;
  /** The forms it is written in, first one first. */
  forms: FormId[];
  /** The client, case or patient it belongs to. */
  folder: string | null;
  /** When a line of a conversation or a paper was last put right by hand. */
  correctedAt?: number;
}

/** One person spoke what they want written, so their own words are the document; the examples are dictations too. */
export const isDictated = (r: Pick<Recording, "origin">): boolean => r.origin === "dictation" || r.origin === "sample";

/** A sound from another app, until its owner says whether it is their dictation or a conversation: nothing is made of it before that. */
export const isUntold = (r: Pick<Recording, "origin" | "notesMs">): boolean => r.origin === "import" && r.notesMs === null;

export interface TranscriptLine {
  /** 1-based and stable: notes cite it. */
  no: number;
  startMs: number;
  endMs: number;
  text: string;
  /** In a dictation: the line as it should read on paper, "" when it leaves no trace there. Missing until it was looked at. */
  clean?: string;
  /** The speaker took something back here, or a word may have been punctuation: worth a look before it is filed. */
  check?: true;
  /** Put right by hand: `clean` in a dictation, where `text` stays what was heard. */
  edited?: boolean;
  /** In a clean text: the speaker asked for a new paragraph before it. */
  begins?: true;
}

export type NoteKind = "point" | "decision" | "task" | "date";

export interface NoteItem {
  id: string;
  kind: NoteKind;
  text: string;
  /** Lines this was taken from, first one first; an item with none is never stored. */
  lines: number[];
  done?: boolean;
  /** Carries a number its own lines do not: the reader compares the two. */
  check?: true;
  /** Taken out by the person; kept so that notes written again leave it out too. */
  gone?: boolean;
}

export interface RecordingNotes {
  recordingId: string;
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
  /** Which pages of the item this file holds; the first one is 1. */
  firstPage: number;
  pages: number;
  addedAt: number;
}

export type FormId = "attendance" | "client" | "visit" | "referral" | "phone";

export interface FormItem {
  id: string;
  section: string;
  /** Empty in the store for a dictation: the sentence is its line, read from there. */
  text: string;
  /** Lines it was taken from, first one first. */
  lines: number[];
  check?: true;
  edited?: true;
}

export interface RecordingForm {
  recordingId: string;
  form: FormId;
  items: FormItem[];
  /** Null until it is written, and in one no model had a hand in: its speaker named the sections. */
  modelId: string | null;
  createdAt: number;
  /** The transcript length it was written from; 0 while it is only asked for. */
  coveredMs: number;
  /** When it was last written; absent while it is only asked for. */
  writtenAt?: number;
  /** What a conversation has given so far, part by part, so an interruption costs one part. */
  parts?: Omit<FormItem, "id">[][];
}
