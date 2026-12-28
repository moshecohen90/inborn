import {
  allowance,
  applyWords,
  carryOver,
  cleanByCode,
  closeUp,
  documentsLeft,
  formOf,
  isDictated,
  isPaper,
  isThick, isUntold,
  learnable,
  monthOf,
  newId,
  PAGE_MS,
  paperItems,
  paperLines,
  placeByName,
  placeDictation,
  readForm,
  titleFrom,
  withWord,
  worthLearning,
  writePaperNotes,
  writeNotes,
  writtenLimit,
  type AskSource,
  type DocumentsMade,
  type FormId,
  type FormItem,
  type LearnedWord,
  type LicenceTier,
  type Message,
  type NewRecording,
  type NoteItem,
  type NotesDraft,
  type NotesPart,
  type Recording,
  type RecordingForm,
  type RecordingHit,
  type RecordingNotes,
  type RecordingOrigin,
  type RecordingPaper,
  type RecordingPatch,
  type RecordingStore,
  type TranscriptLine,
} from "@inborn/core";
import type { AudioSlice, RecorderState, RecorderWords } from "../../modules/recorder";
import { DEV_OPENING } from "../services/prefsTypes";
import { fileTitle } from "./fileTitle";
import { transcribe, type Ears } from "./scribe";

/** The parts of the native module the service drives (modules/recorder). */
export interface Microphone {
  state(): RecorderState;
  start(path: string, words: RecorderWords): Promise<void>;
  pause(): void;
  resume(): void;
  stop(): Promise<RecorderState>;
  setWorking(on: boolean, words: RecorderWords | null): Promise<boolean>;
  repair(path: string): Promise<number>;
  slice(path: string, fromMs: number, minMs: number, maxMs: number, last: boolean, out: string): Promise<AudioSlice | null>;
  peaks(path: string, count: number): Promise<number[]>;
  compress(wav: string, m4a: string): Promise<void>;
  importMedia(uri: string, wav: string): Promise<number>;
  cancelImport(): void;
  /** A kept sound as WAV again; tells nobody and is not what `cancelImport` stops. */
  decode(path: string, wav: string): Promise<number>;
  /** Stops every decode that runs. */
  cancelDecode(): void;
}

export interface RecordingFiles {
  path(name: string): string;
  /** A scratch file outside the recordings folder. */
  temp(name: string): string;
  size(name: string): number;
  exists(name: string): boolean;
  /** Copies a file from anywhere into the recordings folder. */
  adopt(uri: string, name: string): Promise<void>;
  remove(name: string): void;
  removeTemp(name: string): void;
  /** The copies made of an item for other apps. */
  dropShared(id: string): void;
  names(): string[];
  tempNames(): string[];
  /** When the file was last written; undefined when the phone does not say. */
  madeAt(name: string): number | undefined;
}

/** The language model of this phone; one context shared with the chat. */
export interface Writer {
  /** Id of the model that writes notes, null while none is installed. */
  model(): string | null;
  /** Writing takes so long here that it starts only when somebody asks. */
  slow(): boolean;
  /** Someone waits for a chat answer, or is still in the middle of a conversation. */
  busy(): boolean;
  /** Frees the weights: speech and language models do not fit side by side on most phones. Rejects when aborted. */
  release(signal: AbortSignal): Promise<void>;
  /** The whole reply; rejects with `WriterStopped` when the phone (heat, memory) cut it short. */
  complete(messages: Message[], schema: Record<string, unknown>, maxTokens: number, signal: AbortSignal): Promise<string>;
}

export class WriterStopped extends Error {}

export interface RecordingsDeps {
  store: RecordingStore;
  mic: Microphone;
  onMic(listener: { state(s: RecorderState): void; level(durationMs: number): void; imported(share: number): void; stopWork(): void }): () => void;
  ears: Ears & { free(): Promise<void> };
  files: RecordingFiles;
  writer: Writer;
  tier(): LicenceTier;
  words(): RecorderWords;
  dateTitle(at: number): string;
  /** Chinese in the characters this reader uses. */
  inTheirScript?(text: string): string;
  now?(): number;
}

export type WorkStep = "transcript" | "notes" | "form";

/** A photo of one page, or a file with all of them, and what was read from it. */
export interface Sheet {
  kind: RecordingPaper["kind"];
  name: string;
  uri: string;
  pages: string[];
}

/** Everything written about one recording. */
export interface Written {
  lines: TranscriptLine[];
  notes: RecordingNotes | null;
  /** Notes so far, while they are being written. */
  draft: NotesDraft | null;
  forms: RecordingForm[];
  papers: RecordingPaper[];
}

/** A finished dictation that came with the app. */
export interface Example {
  title: string;
  language: string;
  durationMs: number;
  audio: string;
  peaks: number[];
  lines: TranscriptLine[];
  form: FormId;
  items: Pick<FormItem, "section" | "lines">[];
  /** The sentence the first screen shows, and the words of it that were taken back while speaking. */
  opening: { lines: number[]; dropped: string };
}

/** One of them with its row in the list. */
export interface Sample {
  row: Recording;
  example: Example;
}

export interface RecordingsState {
  recordings: Recording[];
  live: { id: string; paused: boolean; silenced: boolean } | null;
  /** `slow`: this phone writes slowly, or by the parts done so far it needs more than a few minutes for the rest. */
  work: { id: string; step: WorkStep; form?: FormId; share: number; slow?: boolean } | null;
  importing: { name: string; share: number; folder: string | null } | null;
  /** The last recording ended without the user (`reason`), or another app had the microphone for `silencedMs` of it; cleared by `seen()`. */
  cutShort: { id: string; reason: "space" | "microphone" | null; silencedMs: number } | null;
  /** The sound of this one is being read to write it out again; `failed`: it could not be, and the text stayed. */
  again: { id: string; failed: boolean } | null;
  /** Work on these stopped with an error or was cut by the phone; it starts again when the app comes back to the front. */
  held: ReadonlySet<string>;
  /** Notes that would not start on their own (a thick paper, a slow phone) and somebody asked for. */
  asked: ReadonlySet<string>;
  /** The user ended the writing of these; it goes on only when they say so. */
  stopped: ReadonlySet<string>;
  /** Free writes out the first recording that runs past its half hour whole, once. */
  gift: string | null;
  /** Every dictation that became a document, and when. */
  documents: DocumentsMade;
  /** The first dictation of this month that stayed plain text because the free documents were used. */
  walled: { id: string; month: string } | null;
  /** The better listener was fetched from this one's page: it can be written out again once the file is here. */
  better: string | null;
  /** Names and terms the person taught Inborn to write. */
  learned: readonly LearnedWord[];
  /** Grows with every edit of a line or an item; nothing in the rows shows those. */
  revision: number;
}

interface Job {
  id: string;
  step: WorkStep;
  form?: FormId;
  ac: AbortController;
}

const PEAKS = 120;
const SLOW_MS = 5 * 60_000;
const wavName = (id: string) => `${id}.wav`;
const m4aName = (id: string) => `${id}.m4a`;
const isWav = (name: string) => name.endsWith(".wav");
const isSound = (name: string) => isWav(name) || name.endsWith(".m4a");
/* The worker's own copies in the cache. */
const againName = (id: string) => `${id}.again.wav`;
const sliceName = (id: string) => `${id}.slice.wav`;

/** What a form waits for: another form, or more of the dictation, is asked about anew. */
const asDue = (r: Recording) => `${r.formDue} ${r.transcribedMs}`;
/** The lines of a dictation with their clean text, also where none was stored yet. */
const onPaper = (lines: readonly TranscriptLine[], language: string | null): TranscriptLine[] => {
  const clean = cleanByCode(lines, language);
  return lines.map(({ check: _, ...l }, i) => ({ ...l, clean: clean[i]!.text, ...(clean[i]!.check && { check: true as const }) }));
};

/**
 * Every recording of the app, and the one worker that turns audio into lines and lines into notes. Work is derived from
 * the rows alone (how far the transcript and the notes reach), so whatever was interrupted continues at the next launch.
 */
export class RecordingsService {
  private state: RecordingsState = { recordings: [], live: null, work: null, importing: null, cutShort: null, again: null, held: new Set(), asked: new Set(), stopped: new Set(), gift: null, documents: {}, walled: null, better: null, learned: [], revision: 0 };
  private readonly listeners = new Set<() => void>();
  private readonly once = new Set<string>();
  private readonly offMic: () => void;
  private job: Job | null = null;
  private loop: Promise<void> | null = null;
  private again = false;
  private closed = false;
  private wanted: string | null = null;
  private waiting: { untilMs: number; go: () => void } | null = null;
  private settling: Promise<void> | null = null;
  private starting = false;
  private resting = false;
  private opening: Promise<void> | null = null;
  private paging: Promise<unknown> = Promise.resolve();
  /** Kept from the worker while something else changes them. */
  private readonly away = new Set<string>();
  /** Their audio is already unpacked in the cache. */
  private readonly decoded = new Set<string>();
  private decoding: Promise<unknown> = Promise.resolve();
  private left: { rows: Recording[]; names: string[] } = { rows: [], names: [] };
  private shipped: () => Example[] = () => [];

  constructor(private readonly d: RecordingsDeps) {
    this.offMic = d.onMic({
      state: (s) => this.onMicState(s),
      level: (ms) => {
        if (this.waiting && ms >= this.waiting.untilMs) this.wake();
      },
      imported: (share) => {
        if (this.state.importing) this.set({ importing: { ...this.state.importing, share } });
      },
      stopWork: () => {
        this.resting = true;
        this.stopWriting();
      },
    });
  }

  getState = (): RecordingsState => this.state;
  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };

  /** What the last run left behind, read before anything new can start. */
  async load(): Promise<void> {
    const names = this.d.files.names();
    const rows = await this.d.store.list();
    const learned = await this.d.store.state("words");
    const gift = await this.d.store.state("gift");
    const documents = await this.d.store.state("documents");
    const walled = await this.d.store.state("walled");
    const better = (await this.d.store.state("better")) || null;
    const asked = await this.d.store.state("asked");
    this.left = { rows, names };
    /* Asked last: a recording can end while the rows are being read, and nobody listens for that yet. */
    const mic = this.d.mic.state();
    /* The page can be reloaded over a recording that never stopped. */
    const live = rows.find((r) => r.stage === "recording" && r.audio && mic.state !== "idle" && mic.path?.endsWith(r.audio));
    this.set({ gift, documents: documents ? (JSON.parse(documents) as DocumentsMade) : {}, walled: walled ? (JSON.parse(walled) as RecordingsState["walled"]) : null, better, asked: new Set(asked ? (JSON.parse(asked) as string[]).filter((id) => rows.some((r) => r.id === id)) : []), learned: learned ? (JSON.parse(learned) as LearnedWord[]) : [], recordings: rows, live: live ? { id: live.id, paused: mic.state === "paused", silenced: mic.silenced } : null });
  }

  /** Once per app run, after `load`: interrupted recordings are sealed, orphaned files go, and unfinished work goes on. */
  open(): Promise<void> {
    this.opening = this.recoverAll().finally(() => {
      this.opening = null;
    });
    return this.opening;
  }

  private async recoverAll(): Promise<void> {
    const { rows, names } = this.left;
    const running = this.state.live?.id;
    const kept = new Set<string>();
    for (const r of rows) {
      if (this.closed) return;
      if (r.stage === "recording" && r.id !== running) await this.recover(r);
      if (r.audio) kept.add(r.audio);
      /* The small file may be on its way in while this list is read. */
      if (r.audio && isWav(r.audio)) kept.add(m4aName(r.id));
      for (const p of await this.d.store.papers(r.id)) kept.add(p.file);
    }
    /* After a repair the database may have lost rows whose files are still here. */
    const repaired = await this.d.store.state("repaired");
    const strays = names.filter((n) => !kept.has(n)).sort((a, b) => Number(isWav(b)) - Number(isWav(a)));
    let all = true;
    for (const name of strays) {
      if (this.closed) return;
      if (repaired === "all" && isSound(name)) all = (await this.takeBack(name)) && all;
      else if (repaired === null || isSound(name)) this.d.files.remove(name);
    }
    if (repaired === "all" && all) await this.d.store.putState("repaired", "papers");
    for (const name of this.d.files.tempNames()) if (name.endsWith(againName("")) || name.endsWith(sliceName("")) || name.startsWith("doc-extract-")) this.d.files.removeTemp(name);
    await this.refresh();
    this.pump();
  }

  /** A sound file the repaired database knows nothing about is an item again. False when it could not be read this time. */
  private async takeBack(name: string): Promise<boolean> {
    const id = name.slice(0, name.lastIndexOf("."));
    const path = this.d.files.path(name);
    try {
      if (await this.d.store.get(id)) {
        this.d.files.remove(name);
        return true;
      }
      const wav = isWav(name) ? path : this.d.files.temp(againName(id));
      const durationMs = isWav(name) ? await this.d.mic.repair(path) : await this.decode(path, wav);
      if (durationMs < 1000) this.d.files.remove(name);
      else {
        const peaks = await this.d.mic.peaks(wav, PEAKS).catch(() => []);
        await this.d.store.add({ ...this.blank(id, "mic", "transcribing", null, this.d.files.madeAt(name)), audio: name, durationMs, sizeBytes: this.d.files.size(name), peaks });
      }
      return true;
    } catch (e: unknown) {
      console.warn(`[recordings] take back ${name}`, e);
      return false;
    } finally {
      this.d.files.removeTemp(againName(id));
    }
  }

  /** Delete everything, and app teardown: nothing may touch the files or the database afterwards. */
  async close(): Promise<void> {
    this.closed = true;
    this.d.mic.cancelImport();
    this.d.mic.cancelDecode();
    if (this.state.live) await this.d.mic.stop().catch(() => undefined);
    this.cancelJob();
    await this.opening?.catch(() => undefined);
    await this.loop?.catch(() => undefined);
    await this.settling?.catch(() => undefined);
    await this.paging;
    this.offMic();
    this.listeners.clear();
  }

  // ── recording ────────────────────────────────────────────────────────────

  /** The microphone permission is asked for by the caller. Rejects with the module's ERR_ codes. `form`: what it is to become. */
  async start(origin: Extract<RecordingOrigin, "mic" | "dictation"> = "mic", form: FormId | null = null, folder: string | null = null): Promise<string> {
    if (this.starting || this.state.live) throw Object.assign(new Error("already recording"), { code: "ERR_BUSY" });
    this.starting = true;
    const id = newId();
    const walled = !!form && !this.mayMake(id);
    try {
      /* The row first: audio with no row is swept away at the next launch, a row with no audio is only an empty line. */
      await this.d.store.add(this.blank(id, origin, "recording", folder));
      if (form && !walled) await this.d.store.putForm(this.unwritten(id, form));
      /* Older recordings can wait: what is being said now is written out first. */
      this.cancelJob();
      try {
        await this.d.mic.start(this.d.files.path(wavName(id)), this.d.words());
      } catch (e: unknown) {
        await this.d.store.remove(id);
        throw e;
      }
      this.set({ live: { id, paused: false, silenced: false }, cutShort: null });
      if (walled) await this.wall(id);
      await this.refresh();
      this.pump();
      return id;
    } finally {
      this.starting = false;
    }
  }

  pause = (): void => this.d.mic.pause();
  resume = (): void => this.d.mic.resume();

  async stop(): Promise<void> {
    const s = await this.d.mic.stop();
    await this.settle(s);
  }

  private onMicState(s: RecorderState): void {
    const live = this.state.live;
    if (!live) return;
    if (s.state === "idle") return void this.settle(s).catch((e: unknown) => console.warn("[recordings] end", e));
    this.set({ live: { ...live, paused: s.state === "paused", silenced: s.silenced } });
  }

  /** The recording ended: by the app, by its notification, or because the phone ran out of room. */
  private settle(s: RecorderState): Promise<void> {
    const live = this.state.live;
    if (!live) return this.settling ?? Promise.resolve();
    const silencedMs = s.silencedMs ?? 0;
    /* The length goes in at once: the worker measures what is left of this recording by it. */
    this.set({
      live: null,
      recordings: this.state.recordings.map((r) => (r.id === live.id ? { ...r, durationMs: s.durationMs } : r)),
      ...(s.endedBy || silencedMs >= 1000 ? { cutShort: { id: live.id, reason: s.endedBy, silencedMs } } : {}),
    });
    this.settling = (async () => {
      this.keepAwake();
      /* Measuring the peaks takes a while, and a refresh meanwhile would bring back a length of 0. */
      await this.d.store.patch(live.id, { durationMs: s.durationMs });
      await this.d.store.patch(live.id, await this.recorded(live.id, s.durationMs));
      await this.claimGift(live.id, s.durationMs);
      await this.refresh();
      this.wake();
      this.pump();
    })().finally(() => {
      this.settling = null;
    });
    return this.settling;
  }

  private async recorded(id: string, durationMs: number): Promise<RecordingPatch> {
    const name = wavName(id);
    const peaks = await this.d.mic.peaks(this.d.files.path(name), PEAKS).catch(() => []);
    return { stage: "transcribing", durationMs, sizeBytes: this.d.files.size(name), peaks };
  }

  /** Only once the row is there: a gift must not go to a recording that was never kept. */
  private async claimGift(id: string, durationMs: number): Promise<void> {
    if (this.state.gift || !allowance(this.d.tier(), durationMs).lockedMs) return;
    await this.d.store.putState("gift", id);
    this.set({ gift: id });
  }

  private async recover(r: Recording): Promise<void> {
    if (r.audio && this.d.files.exists(r.audio)) {
      let ms: number;
      try {
        ms = await this.d.mic.repair(this.d.files.path(r.audio));
      } catch (e: unknown) {
        /* It may be readable next time; until then the row and the file stay. */
        console.warn(`[recordings] repair of ${r.id}`, e);
        this.set({ held: new Set([...this.state.held, r.id]) });
        return;
      }
      if (ms >= 1000) {
        await this.d.store.patch(r.id, await this.recorded(r.id, ms));
        return this.claimGift(r.id, ms);
      }
    }
    /* What was written out while it ran outlives its sound. */
    if (await this.d.store.lastLine(r.id)) await this.d.store.patch(r.id, { stage: "ready", audio: null, sizeBytes: 0, durationMs: r.transcribedMs });
    else await this.d.store.remove(r.id);
  }

  /** Null without a limit. */
  documentsLeft = (): number | null => documentsLeft(this.d.tier(), this.state.documents, this.now());

  /** A dictation counts once, whatever is made of it; what came with the app never does. */
  mayMake(id: string): boolean {
    return this.documentsLeft() !== 0 || id in this.state.documents || this.state.recordings.some((r) => r.id === id && r.origin === "sample");
  }

  /** Counted once it is written, and once for a dictation, whatever is made of it. */
  private async countDocument(r: Recording): Promise<void> {
    if (r.origin === "sample" || r.id in this.state.documents || this.documentsLeft() === null) return;
    const documents = { ...this.state.documents, [r.id]: monthOf(this.now()) };
    await this.d.store.putState("documents", JSON.stringify(documents));
    this.set({ documents });
  }

  /** QA builds only: this many were made this month, the real ones among them. */
  async pretendDocuments(n: number): Promise<void> {
    const real = Object.entries(this.state.documents).filter(([id]) => !id.startsWith("qa-"));
    const rest = Array.from({ length: Math.max(0, n - real.length) }, (_, i) => [`qa-${i}`, monthOf(this.now())]);
    const documents = Object.fromEntries([...real, ...rest]) as DocumentsMade;
    await this.d.store.putState("documents", JSON.stringify(documents));
    this.set({ documents });
  }

  /** The one page that says, once a month, why a dictation stayed plain text. */
  isWalled = (id: string): boolean => this.state.walled?.id === id && this.state.walled.month === monthOf(this.now()) && !this.mayMake(id);

  private async wall(id: string): Promise<void> {
    const month = monthOf(this.now());
    if (this.state.walled?.month === month) return;
    const walled = { id, month };
    await this.d.store.putState("walled", JSON.stringify(walled));
    this.set({ walled });
  }

  private now = (): number => this.d.now?.() ?? Date.now();

  /** What was bought, or Premium for the one recording Free gives whole. */
  tierOf(id: string): LicenceTier {
    return this.state.gift === id ? "pro" : this.d.tier();
  }

  private blank(id: string, origin: Recording["origin"], stage: Recording["stage"], folder: string | null = null, at = this.now()): NewRecording {
    return { id, title: this.d.dateTitle(at), titleSource: "date", origin, createdAt: at, durationMs: 0, audio: wavName(id), sizeBytes: 0, stage, language: null, transcribedMs: 0, peaks: [], folder };
  }

  // ── other sources and edits ──────────────────────────────────────────────

  /** An audio or video file from another app. */
  async importAudio(uri: string, name: string, folder: string | null = null): Promise<string> {
    if (this.state.importing) throw Object.assign(new Error("already importing"), { code: "ERR_BUSY" });
    const id = newId();
    let durationMs: number;
    this.set({ importing: { name, share: 0, folder } });
    try {
      durationMs = await this.d.mic.importMedia(uri, this.d.files.path(wavName(id)));
      if (this.closed) throw Object.assign(new Error("closed"), { code: "ERR_CANCELLED" });
      const made = await this.recorded(id, durationMs);
      /* The folder as it is called by now. */
      await this.d.store.add({ ...this.blank(id, "import", "transcribing", this.getState().importing?.folder ?? null), ...fileTitle(name), ...made });
    } catch (e: unknown) {
      this.d.files.remove(wavName(id));
      throw e;
    } finally {
      this.set({ importing: null });
    }
    await this.claimGift(id, durationMs);
    this.wanted = id;
    await this.refresh();
    this.pump();
    return id;
  }

  cancelImport = (): void => this.d.mic.cancelImport();

  /** A letter or a document as an item of its own. Without a file name it carries its date until its notes name it. */
  async addPaper(sheets: readonly Sheet[], language: string | null, fileName = "", folder: string | null = null): Promise<string> {
    const id = newId();
    await this.pages(id, sheets, { ...this.blank(id, "paper", "ready", folder), ...fileTitle(fileName), audio: null, language });
    return id;
  }

  /** More pages for a letter that is already there; its notes are written again with them. */
  addPages = (id: string, sheets: readonly Sheet[]): Promise<void> => this.pages(id, sheets);

  /** One after another: each batch counts its pages from where the last one ended. */
  private pages(id: string, sheets: readonly Sheet[], fresh?: NewRecording): Promise<void> {
    const turn = this.paging.then(() => this.putPages(id, sheets, fresh));
    this.paging = turn.catch(() => undefined);
    return turn;
  }

  private async putPages(id: string, sheets: readonly Sheet[], fresh?: NewRecording): Promise<void> {
    await this.leave(id);
    const papers: RecordingPaper[] = [];
    try {
      const [r, last] = fresh ? [fresh, null] : await Promise.all([this.d.store.get(id), this.d.store.lastLine(id)]);
      if (!r) return this.free(id);
      const had = r.durationMs / PAGE_MS;
      const texts = sheets.flatMap((s) => s.pages);
      let bytes = 0;
      let firstPage = had + 1;
      for (const s of sheets) {
        const paperId = newId();
        const file = `${paperId}.${/\.([a-z0-9]{2,5})$/i.exec(s.uri.split("?")[0]!)?.[1]?.toLowerCase() ?? (s.kind === "pdf" ? "pdf" : "jpg")}`;
        papers.push({ id: paperId, recordingId: id, kind: s.kind, name: s.name, file, firstPage, pages: s.pages.length, addedAt: this.now() });
        await this.d.files.adopt(s.uri, file);
        bytes += this.d.files.size(file);
        firstPage += s.pages.length;
      }
      await this.d.store.addPages(id, { papers, lines: paperLines(texts, { pages: had, lines: last?.no ?? 0 }), durationMs: (had + texts.length) * PAGE_MS, bytes }, fresh);
    } catch (e: unknown) {
      for (const p of papers) this.d.files.remove(p.file);
      this.free(id);
      this.pump();
      throw e;
    }
    await this.first(id);
  }

  /** Once per phone, so that the first look at the list shows what a dictation becomes. */
  async addExamples(examples: () => Example[]): Promise<void> {
    this.shipped = examples;
    if (DEV_OPENING ? this.state.recordings.some((r) => r.origin === "sample") : this.state.recordings.length || (await this.d.store.state("example"))) return;
    for (const e of examples()) {
      const id = newId();
      await this.d.files.adopt(e.audio, m4aName(id));
      await this.d.store.add({
        ...this.blank(id, "sample", "ready"),
        title: e.title,
        titleSource: "written",
        audio: m4aName(id),
        durationMs: e.durationMs,
        sizeBytes: this.d.files.size(m4aName(id)),
        peaks: e.peaks,
      });
      await this.d.store.commitLines(id, e.lines, e.durationMs, e.language);
      const items = e.items.map((i) => ({ ...i, id: newId(), text: "" }));
      await this.d.store.putForm({ ...this.unwritten(id, e.form), items, modelId: "example", coveredMs: e.durationMs });
      await this.d.store.putState("example", id);
    }
    await this.refresh();
  }

  /** Those still in the list; empty when their files cannot be read. */
  samples(): Sample[] {
    try {
      return this.shipped().flatMap((example) => {
        const row = this.state.recordings.find((r) => r.origin === "sample" && r.language === example.language && r.forms[0] === example.form);
        return row ? [{ row, example }] : [];
      });
    } catch (e: unknown) {
      console.warn("[recordings] examples", e);
      return [];
    }
  }

  async read(id: string): Promise<Written> {
    const s = this.d.store;
    const [heard, notes, draft, forms, papers] = await Promise.all([s.lines(id), s.notes(id), s.draft(id), s.forms(id), s.papers(id)]);
    const r = this.state.recordings.find((x) => x.id === id);
    const lines = r && isDictated(r) ? onPaper(heard, r.language) : heard;
    const said = <I extends NoteItem | NotesPart["items"][number]>(items: readonly I[]): I[] => (r && isPaper(r) ? paperItems(items, lines) : [...items]);
    return {
      lines,
      notes: notes && { ...notes, items: said(notes.items.filter((i) => !i.gone)) },
      draft: draft && { ...draft, parts: draft.parts.map((p) => ({ ...p, items: said(p.items) })) },
      forms: forms.map((f) => readForm(f, lines, r?.language ?? null)),
      papers,
    };
  }

  path = (file: string): string => this.d.files.path(file);

  /** What a question may be answered from: one item, or everything kept. */
  async sources(ids: readonly string[]): Promise<AskSource[]> {
    const out: AskSource[] = [];
    for (const r of this.state.recordings) {
      if (!ids.includes(r.id)) continue;
      const { lines: all, notes } = await this.read(r.id);
      const lines = isDictated(r) ? all.filter((l) => l.clean).map((l) => ({ ...l, text: l.clean!.replace(/\n/g, " ") })) : all;
      if (lines.length) out.push({ recordingId: r.id, title: r.title, when: this.d.dateTitle(r.createdAt), lines, paper: isPaper(r), talk: !isPaper(r) && !isDictated(r), notes: notes ? { items: notes.items } : undefined });
    }
    return out;
  }

  search = (query: string): Promise<RecordingHit[]> => this.d.store.search(query.split(/\s+/));

  /**
   * A word heard wrong, put right by hand. In a dictation that is the clean text, and with it every form that uses the line.
   * Returns a word that was put right the same way before, so the person can be asked whether to always write it so.
   */
  async correct(id: string, no: number, text: string): Promise<LearnedWord | null> {
    const r = this.state.recordings.find((x) => x.id === id);
    if (!r) throw new Error("no such item");
    /* A spoken "new paragraph" can stand inside a line of clean text. */
    const said = isDictated(r) ? text.replace(/[^\S\n]+/g, " ").replace(/\s*\n\s*/g, "\n").trim() : text.replace(/\s+/g, " ").trim();
    if (!said) return null;
    /* Only a dictation keeps what was heard beside the correction. */
    const old = r.origin === "dictation" ? onPaper(await this.d.store.lines(id), r.language).find((l) => l.no === no) : undefined;
    await this.d.store.editLine(id, no, said, isDictated(r) ? "clean" : "text", this.now());
    /* Their documents and notes read the lines themselves; what a model wrote about a talk is written again. */
    if (isDictated(r) || isPaper(r)) this.edited();
    else await this.startOver(id);
    for (const pair of old ? learnable(old.clean!, said, r.language) : []) {
      if (this.once.has(pair.heard) || this.state.learned.some((w) => w.heard === pair.heard && w.meant === pair.meant)) continue;
      const hits = await this.d.store.search([pair.heard], 500);
      const word = worthLearning(pair, hits.flatMap((h) => (h.line && !(h.recordingId === id && h.line.no === no) ? [h.line] : [])));
      if (word) return word;
    }
    return null;
  }

  /** From now on it is written this way whenever it is heard. */
  learn = (word: LearnedWord): Promise<void> => this.know(withWord(this.state.learned, word));

  /** The person fixed it here only; not asked about again until the app starts anew. */
  onlyHere = (word: LearnedWord): void => void this.once.add(word.heard);

  forget = (word: LearnedWord): Promise<void> => this.know(this.state.learned.filter((w) => w.heard !== word.heard));

  private async know(learned: readonly LearnedWord[]): Promise<void> {
    await this.d.store.putState("words", JSON.stringify(learned));
    this.set({ learned });
  }

  /** Takes a sentence out of the clean text of a dictation; it stays in what was spoken. */
  async strike(id: string, no: number): Promise<void> {
    await this.d.store.editLine(id, no, "", "clean");
    this.edited();
  }

  /** Writes it in this form, or writes the form again from the text as it stands now. */
  async askForm(id: string, form: FormId): Promise<void> {
    if (!this.mayMake(id)) return this.wall(id);
    await this.leave(id);
    const had = (await this.d.store.forms(id)).find((f) => f.form === form);
    /* What the person wrote or moved in it by hand outlives a new version. */
    await this.d.store.putForm({ ...this.unwritten(id, form), ...(had && { createdAt: had.createdAt, items: had.items.filter((i) => i.edited) }) });
    await this.first(id);
  }

  async dropForm(id: string, form: FormId): Promise<void> {
    await this.leave(id);
    await this.d.store.dropForm(id, form);
    await this.first(id);
  }

  /** Moves a sentence of a form to another section or puts it in other words; null takes it out. */
  async editForm(id: string, form: FormId, itemId: string, change: { section?: string; text?: string } | null): Promise<LearnedWord | null> {
    const f = (await this.d.store.forms(id)).find((x) => x.form === form);
    const item = f?.items.find((i) => i.id === itemId);
    /* Written again meanwhile: what was typed must not look saved. */
    if (!f || !item) throw new Error("no such sentence");
    const text = change?.text?.replace(/\s+/g, " ").trim();
    if (text !== undefined && !item.text) return this.correct(id, item.lines[0]!, text);
    if (text === "") return null;
    const { check, ...rest } = item;
    const next: FormItem = { ...rest, ...(change?.section && { section: change.section }), ...(text ? { text } : check && { check }), edited: true };
    await this.d.store.putForm({ ...f, items: f.items.flatMap((i) => (i.id !== itemId ? [i] : change ? [next] : [])) });
    this.edited();
    return null;
  }

  private unwritten(id: string, form: FormId): RecordingForm {
    return { recordingId: id, form, items: [], modelId: null, createdAt: this.now(), coveredMs: 0 };
  }

  tick = (id: string, itemId: string, done: boolean): Promise<void> => this.items(id, (all) => all.map((i) => (i.id === itemId ? { ...i, done } : i)));

  dropItem = (id: string, itemId: string): Promise<void> => this.items(id, (all) => all.map((i) => (i.id === itemId ? { ...i, gone: true } : i)));

  /** The person compared the number with what was said. */
  approve = (id: string, itemId: string): Promise<void> => this.items(id, (all) => all.map(({ check, ...i }) => (check && i.id !== itemId ? { ...i, check } : i)));

  private async items(id: string, change: (items: NoteItem[]) => NoteItem[]): Promise<void> {
    const notes = await this.d.store.notes(id);
    if (!notes) return;
    await this.d.store.putItems(id, change(notes.items));
    await this.refresh();
    this.edited();
  }

  /** Lines changed under what is being written from them: that begins again, and finished notes stay as they are. */
  private async startOver(id: string): Promise<void> {
    const busy = this.job?.id === id && this.job.step !== "transcript";
    if (busy) await this.leave(id);
    await this.d.store.dropDrafts(id);
    await this.refresh();
    this.edited();
    if (!busy) return;
    this.free(id);
    this.pump();
  }

  private edited(): void {
    this.set({ revision: this.state.revision + 1 });
  }

  async rename(id: string, title: string): Promise<void> {
    await this.d.store.patch(id, { title: title.trim(), titleSource: "user" });
    await this.refresh();
  }

  /** Null takes it out. */
  async putFolder(id: string, folder: string | null): Promise<void> {
    await this.d.store.patch(id, { folder: folder?.trim() || null });
    await this.refresh();
  }

  /** Null, or nothing typed, leaves its items without a folder. */
  async renameFolder(from: string, to: string | null): Promise<void> {
    const name = to?.trim() || null;
    if (this.state.importing?.folder === from) this.set({ importing: { ...this.state.importing, folder: name } });
    await this.d.store.renameFolder(from, name);
    await this.refresh();
  }

  async remove(id: string): Promise<void> {
    if (this.state.live?.id === id) await this.stop();
    await this.leave(id);
    const papers = await this.d.store.papers(id);
    await this.d.store.remove(id);
    for (const name of [wavName(id), m4aName(id), ...papers.map((p) => p.file)]) this.d.files.remove(name);
    for (const name of [againName(id), sliceName(id)]) this.d.files.removeTemp(name);
    this.d.files.dropShared(id);
    this.decoded.delete(id);
    await this.refresh();
    this.free(id);
  }

  /** A file from somebody's own recorder is their dictation, and a dictation can turn out to be a conversation. `form`: what it is to become. */
  async retake(id: string, origin: "dictation" | "mic", form: FormId | null = null): Promise<void> {
    if (this.state.live?.id === id) return;
    await this.leave(id);
    await this.d.store.retake(id, origin);
    if (form && this.mayMake(id)) await this.d.store.putForm(this.unwritten(id, form));
    else if (form) await this.wall(id);
    const r = await this.d.store.get(id);
    if (origin === "dictation" && r?.stage === "ready") await this.clean(r);
    await this.refresh();
    this.edited();
    this.free(id);
    this.pump();
  }

  async wantsBetter(id: string | null): Promise<void> {
    this.set({ better: id });
    await this.d.store.putState("better", id ?? "");
  }

  /** Write it out again, in a language the user picked because the one heard was wrong. */
  async rewrite(id: string, language: string | null): Promise<void> {
    /* Without its audio the text is all there is. */
    const audio = this.state.recordings.find((r) => r.id === id)?.audio;
    if (!audio) return;
    await this.leave(id);
    /* Another item's sound may be being read; this one was asked for. */
    this.cancelJob();
    this.set({ again: { id, failed: false } });
    try {
      /* The old text goes only once the sound could be read. */
      if (!isWav(audio)) {
        await this.decode(this.d.files.path(audio), this.d.files.temp(againName(id)));
        this.decoded.add(id);
      }
      await this.d.store.clearLines(id, language);
      if (this.state.better === id) await this.wantsBetter(null);
      this.set({ again: null });
    } catch (e: unknown) {
      this.set({ again: { id, failed: true } });
      this.decoded.delete(id);
      this.d.files.removeTemp(againName(id));
      this.free(id);
      this.pump();
      throw e;
    }
    await this.first(id);
  }

  /** Notes again, after the transcript was corrected or a better model arrived. */
  async renewNotes(id: string): Promise<void> {
    await this.leave(id);
    await this.d.store.renewNotes(id);
    await this.writeNow(id);
  }

  /** Notes that wait to be asked for; the wish outlives the app, because on a slow phone the writing can too. */
  async writeNow(id: string): Promise<void> {
    this.set({ asked: new Set(this.state.asked).add(id) });
    await this.d.store.putState("asked", JSON.stringify([...this.state.asked]));
    await this.first(id);
  }

  /** Somebody asked for this one: it goes ahead of the others, also after a failure or a stop. */
  async first(id: string): Promise<void> {
    this.wanted = id;
    this.resting = false;
    this.free(id);
    await this.refresh();
    this.pump();
  }

  /** The item on screen goes ahead of the others and gets another chance; what the person stopped stays stopped. */
  async show(id: string): Promise<void> {
    this.wanted = id;
    this.wordless.delete(id);
    if (this.state.held.has(id)) this.set({ held: new Set([...this.state.held].filter((x) => x !== id)) });
    await this.refresh();
    this.pump();
  }

  /** The app came to the front or Premium was bought: also what failed before gets another chance. */
  look(): void {
    this.resting = false;
    if (this.state.held.size) this.set({ held: new Set() });
    const unsealed = this.state.recordings.filter((r) => r.stage === "recording" && r.id !== this.state.live?.id);
    if (unsealed.length && !this.opening && !this.starting && !this.settling) {
      this.opening = this.seal(unsealed)
        .catch((e: unknown) => console.warn("[recordings] seal", e))
        .finally(() => {
          this.opening = null;
        });
    }
    this.pump();
  }

  private async seal(rows: readonly Recording[]): Promise<void> {
    for (const r of rows) {
      if (this.closed) return;
      await this.recover(r);
    }
    await this.refresh();
    this.pump();
  }

  /** A model arrived or the chat went quiet. */
  poke = (): void => this.pump();

  /** Someone waits for a chat answer: whatever runs stops, and the speech models have left the memory once this resolves. */
  async yieldToChat(): Promise<void> {
    this.cancelJob();
    await this.d.ears.free();
  }

  /** Nothing is written until the next `look`; for a system that forbids the work behind a closed app. */
  async rest(): Promise<void> {
    this.resting = true;
    await this.yieldToChat();
  }

  /** What is written so far stays, and the rest waits for `first`. */
  stopWriting(): void {
    if (this.job) this.set({ stopped: new Set(this.state.stopped).add(this.job.id) });
    this.cancelJob();
  }

  seen = (): void => this.set({ cutShort: null });
  /** Leaving the page: a failure was read there, and a reading under way goes on. */
  seenAgain = (id: string): void => {
    if (this.state.again?.id === id && this.state.again.failed) this.set({ again: null });
  };

  // ── the worker ───────────────────────────────────────────────────────────

  private pump(): void {
    this.again = true;
    if (this.loop || this.closed) return;
    this.loop = this.work()
      .catch((e: unknown) => console.warn("[recordings] worker", e))
      .finally(() => {
        this.loop = null;
        if (this.again && !this.closed) this.pump();
      });
  }

  private async work(): Promise<void> {
    while (!this.closed) {
      this.again = false;
      const next = this.next();
      if (!next) break;
      const job: Job = { ...next, ac: new AbortController() };
      this.job = job;
      this.keepAwake();
      const slow = job.step !== "transcript" && this.d.writer.slow();
      this.set({ work: { id: job.id, step: job.step, form: job.form, share: 0, slow } });
      try {
        await { transcript: this.hear, notes: this.note, form: this.fill }[job.step].call(this, job);
      } catch (e: unknown) {
        if (!job.ac.signal.aborted) {
          if (!(e instanceof WriterStopped)) console.warn(`[recordings] ${job.step} of ${job.id}`, e);
          this.set({ held: new Set([...this.state.held, job.id]) });
        }
      } finally {
        this.job = null;
        this.set({ work: null });
      }
      if (!this.closed) await this.refresh();
    }
    await this.d.ears.free();
    /* Also after a recording that needs nothing more: the service waits for this answer before it leaves. */
    if (!this.again || this.closed) await this.d.mic.setWorking(false, null).catch(() => false);
  }

  /** The recording being made, then the one the user asked for, then newest first; every transcript before any notes. */
  private next(): Omit<Job, "ac"> | null {
    if (this.resting || this.d.writer.busy()) return null;
    const { live, held, stopped, recordings } = this.state;
    const order = [...recordings].sort((a, b) => Number(b.id === live?.id) - Number(a.id === live?.id) || Number(b.id === this.wanted) - Number(a.id === this.wanted));
    const open = order.filter((r) => !held.has(r.id) && !stopped.has(r.id) && !this.away.has(r.id));
    const spoken = open.find((r) => this.owesTranscript(r));
    if (spoken) return { id: spoken.id, step: "transcript" };
    const dictated = open.find((r) => this.unnamed.get(r.id) !== asDue(r) && this.owesWriting(r)?.form);
    if (dictated) return { id: dictated.id, step: "form", form: dictated.formDue! };
    /* While the microphone is open the language model stays out of memory. */
    if (live || !this.d.writer.model()) return null;
    for (const r of open) {
      const owed = this.owesWriting(r);
      if (owed) return { id: r.id, ...owed };
    }
    return null;
  }

  /** A dictation is clean the moment it is heard and owes only the forms somebody asked for; everything else gets its notes. */
  private owesWriting(r: Recording): Pick<Job, "step" | "form"> | null {
    if (r.stage !== "ready" || !r.transcribedMs || this.wordless.has(r.id)) return null;
    if (isDictated(r)) return r.formDue ? { step: "form", form: r.formDue } : null;
    return !isUntold(r) && (r.notesMs === null || r.notesMs < r.transcribedMs) && (this.state.asked.has(r.id) || !(isThick(r) || this.d.writer.slow())) ? { step: "notes" } : null;
  }

  /** Dictations whose speaker did not name the sections of the form they are to become: those wait for the model. */
  private readonly unnamed = new Map<string, string>();

  /** Recordings nobody spoke in: nothing to write from. */
  private readonly wordless = new Set<string>();

  private owesTranscript(r: Recording): boolean {
    if (!r.audio) return false;
    if (r.id === this.state.live?.id) {
      const limit = this.liveLimit();
      return limit === null || r.transcribedMs < limit;
    }
    if (r.stage === "recording") return false;
    return r.stage === "transcribing" || r.transcribedMs < allowance(this.tierOf(r.id), r.durationMs).writtenMs;
  }

  /** A recording that would be given whole anyway is not stopped at the half hour. */
  private liveLimit = (): number | null => (this.state.gift ? writtenLimit(this.d.tier()) : null);

  private async hear(job: Job): Promise<void> {
    const { id } = job;
    const r = await this.d.store.get(id);
    if (!r?.audio) return;
    await this.d.writer.release(job.ac.signal);
    const live = () => this.state.live?.id === id;
    const scratch = sliceName(id);
    /* Only a finished recording is .m4a; more of it is written when Premium arrives or the language is corrected. */
    const decoded = isWav(r.audio) ? null : againName(id);
    try {
      if (decoded && !this.decoded.delete(id)) await this.decode(this.d.files.path(r.audio), this.d.files.temp(decoded), job.ac.signal);
      const source = decoded ? this.d.files.temp(decoded) : this.d.files.path(r.audio);
      const target = () => {
        const now = this.state.recordings.find((x) => x.id === id);
        return allowance(this.tierOf(id), now?.durationMs || r.durationMs).writtenMs;
      };
      let cut = null as number | null;
      const at = await transcribe({
        recording: r,
        store: this.d.store,
        ears: this.d.ears,
        slice: async (from, min, max, last) => {
          const s = await this.d.mic.slice(source, from, min, max, last, this.d.files.temp(scratch));
          return s && { path: this.d.files.temp(scratch), endMs: s.endMs, peakDb: s.peakDb };
        },
        live,
        more: (untilMs) => this.moreAudio(untilMs, job.ac.signal),
        limitMs: () => (cut = live() ? this.liveLimit() : target()),
        spell: (text, language) => applyWords(this.inScript(text, language), this.state.learned),
        signal: job.ac.signal,
        onProgress: (ms) => {
          this.keepAwake();
          this.set({
            recordings: this.state.recordings.map((x) => (x.id === id ? { ...x, transcribedMs: ms } : x)),
            work: { id, step: "transcript", share: live() ? 1 : Math.min(1, ms / Math.max(1, target())) },
          });
        },
      });
      if (job.ac.signal.aborted || live()) return;
      await this.settling?.catch(() => undefined);
      /* It stopped where a recording still running is cut, or at an older length: the rest is another round. */
      const now = await this.d.store.get(id);
      if (cut !== null && at >= cut && now && cut < allowance(this.tierOf(id), now.durationMs).writtenMs) return;
      await this.finish(id, at);
    } finally {
      this.d.files.removeTemp(scratch);
      if (decoded) this.d.files.removeTemp(decoded);
    }
  }

  /** Everything this tier writes is written: the big file gives way to a small one, and a dictation gets its clean text. */
  private async finish(id: string, at: number): Promise<void> {
    const r = await this.d.store.get(id);
    if (!r?.audio) return;
    const done: RecordingPatch = { stage: "ready", transcribedMs: Math.max(at, allowance(this.tierOf(id), r.durationMs).writtenMs) };
    if (isDictated(r)) await this.clean(r);
    if (isWav(r.audio)) {
      const small = m4aName(id);
      try {
        await this.d.mic.compress(this.d.files.path(r.audio), this.d.files.path(small));
        await this.d.store.patch(id, { ...done, audio: small, sizeBytes: this.d.files.size(small) });
        this.d.files.remove(r.audio);
        return;
      } catch (e: unknown) {
        /* The original still plays; it only takes more room. */
        console.warn("[recordings] compress", e);
        this.d.files.remove(small);
      }
    }
    await this.d.store.patch(id, done);
  }

  /** No language model has a hand in a dictation's own words: it is done the moment it is heard, on every phone. */
  private async clean(r: Recording): Promise<void> {
    const clean = cleanByCode(await this.d.store.lines(r.id), r.language);
    await this.d.store.putClean(r.id, clean);
    await this.name(r.id, titleFrom(clean, r.language));
  }

  /** Read again: the user may have named it meanwhile. */
  private async name(id: string, title: string): Promise<void> {
    const now = await this.d.store.get(id);
    if (title && now?.titleSource !== "user") await this.d.store.patch(id, { title, titleSource: "written" });
  }

  private inScript = (text: string, language: string | null): string => (language?.startsWith("zh") ? (this.d.inTheirScript?.(text) ?? text) : text);

  /** What the writer wrote, the way it is printed here: its Chinese comes in either kind of characters, often both in one reply. */
  asPrinted = (text: string, language: string | null): string => closeUp(this.inScript(text, language), language);

  /** The reply's keys stay as the model wrote them: a dictation's lines are found again by theirs. */
  private completeFor = (job: Job, language: string | null) => async (messages: Message[], schema: Record<string, unknown>, maxTokens: number) =>
    (await this.d.writer.complete(messages, schema, maxTokens, job.ac.signal)).replace(/"(?:[^"\\]|\\.)*"(\s*:)?/g, (s: string, key?: string) => (key ? s : this.asPrinted(s, language)));

  private async fill(job: Job): Promise<void> {
    const { id } = job;
    const [r, { lines }] = await Promise.all([this.d.store.get(id), this.read(id)]);
    const form = formOf(job.form ?? "");
    if (!r) return;
    if (!form) throw new Error(`unknown form ${job.form}`);
    if (!lines.some((l) => l.clean ?? l.text)) return void this.wordless.add(id);
    const clean = lines.map((l) => ({ no: l.no, text: l.clean ?? l.text, ...(l.check && { check: l.check }) }));
    const named = placeByName(form, lines, clean, r.language, !!this.d.writer.model());
    const modelId = named ? null : this.d.writer.model();
    if (!named) {
      if (this.unnamed.get(id) !== asDue(r)) return void this.unnamed.set(id, asDue(r));
      if (!modelId) return;
      await this.d.ears.free();
    }
    const onPart = (share: number) => {
      this.keepAwake();
      this.set({ work: { id, step: "form", form: form.id, share, slow: this.d.writer.slow() } });
    };
    const filled = named ?? (await placeDictation(form, lines, clean, { complete: this.completeFor(job, r.language), language: r.language, signal: job.ac.signal, onPart }));
    if (job.ac.signal.aborted) return;
    if (!filled) throw new Error("the model wrote nothing usable");
    /* Read last: sentences can be moved, and the form dropped, while it is being written. */
    const f = (await this.d.store.forms(id)).find((x) => x.form === form.id);
    if (!f) return;
    const kept = f.items.filter((i) => i.edited);
    const fresh = filled.items.filter((i) => !kept.some((k) => k.lines[0] === i.lines[0])).map((i) => ({ ...i, id: newId(), text: "" }));
    const items = [...kept, ...fresh];
    await this.d.store.putForm({ ...f, items, modelId, coveredMs: r.transcribedMs });
    await this.countDocument(r);
    await this.name(id, filled.title);
  }

  private async note(job: Job): Promise<void> {
    const { id } = job;
    const [r, lines, draft] = await Promise.all([this.d.store.get(id), this.d.store.lines(id), this.d.store.draft(id)]);
    const modelId = this.d.writer.model();
    if (!r || !modelId) return;
    if (!lines.length) return void this.wordless.add(id);
    await this.d.ears.free();
    const coveredMs = r.transcribedMs;
    const already = draft?.coveredMs === coveredMs ? draft.parts : [];
    const startedAt = Date.now();
    const written = await (isPaper(r) ? writePaperNotes : writeNotes)(lines, {
      complete: this.completeFor(job, r.language),
      language: r.language,
      done: already,
      onPart: async (parts, steps) => {
        await this.d.store.putDraft(id, { parts: [...parts], coveredMs });
        this.keepAwake();
        const perPart = (Date.now() - startedAt) / Math.max(1, parts.length - already.length);
        this.set({ work: { id, step: "notes", share: parts.length / steps, slow: perPart * (steps - parts.length) > SLOW_MS } });
      },
      signal: job.ac.signal,
    });
    if (job.ac.signal.aborted) return;
    if (!written) throw new Error("the model wrote nothing usable");
    /* Read last: things are ticked off while the notes are being written again. */
    const old = await this.d.store.notes(id);
    await this.d.store.putNotes({
      recordingId: id,
      items: carryOver(old?.items ?? [], written.items.map((i) => ({ ...i, id: newId() }))),
      modelId,
      createdAt: this.now(),
      coveredMs,
    });
    await this.name(id, written.title);
  }

  /** One at a time: the recorder stops all decodes together, and a cancelled one must not take another item's with it. */
  private decode(path: string, wav: string, signal?: AbortSignal): Promise<number> {
    const run = this.decoding.then(async () => {
      if (this.closed || signal?.aborted) throw Object.assign(new Error("cancelled"), { code: "ERR_CANCELLED" });
      const stop = () => this.d.mic.cancelDecode();
      signal?.addEventListener("abort", stop, { once: true });
      try {
        return await this.d.mic.decode(path, wav);
      } finally {
        signal?.removeEventListener("abort", stop);
      }
    });
    this.decoding = run.catch(() => undefined);
    return run;
  }

  private moreAudio(untilMs: number, signal: AbortSignal): Promise<void> {
    if (signal.aborted) return Promise.resolve();
    return new Promise((resolve) => {
      const go = () => {
        this.waiting = null;
        signal.removeEventListener("abort", go);
        resolve();
      };
      signal.addEventListener("abort", go, { once: true });
      this.waiting = { untilMs, go };
    });
  }

  private wake(): void {
    this.waiting?.go();
  }

  /** Asked again at every step: the hold on the processor runs out by itself, in case this side dies. */
  private keepAwake(): void {
    if (!this.state.live) void this.d.mic.setWorking(true, this.d.words()).catch(() => false);
  }

  private cancelJob(): void {
    this.job?.ac.abort();
  }

  /** Keeps the worker off this recording, waiting until it let go; `first` or `free` gives it back. */
  private async leave(id: string): Promise<void> {
    this.away.add(id);
    if (this.job?.id !== id) return;
    this.cancelJob();
    await new Promise<void>((resolve) => {
      if (this.job?.id !== id) return resolve();
      const off = this.subscribe(() => {
        if (this.job?.id === id) return;
        off();
        resolve();
      });
    });
  }

  private free(id: string): void {
    this.wordless.delete(id);
    this.unnamed.delete(id);
    this.away.delete(id);
    if (!this.state.held.has(id) && !this.state.stopped.has(id)) return;
    const without = (ids: ReadonlySet<string>) => new Set([...ids].filter((x) => x !== id));
    this.set({ held: without(this.state.held), stopped: without(this.state.stopped) });
  }

  private async refresh(): Promise<void> {
    this.set({ recordings: await this.d.store.list() });
  }

  private set(patch: Partial<RecordingsState>): void {
    this.state = { ...this.state, ...patch };
    for (const l of [...this.listeners]) l();
  }
}
