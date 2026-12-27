import { appendLines, linesFromSlice, pauseIn, type HeardSegment, type Recording, type RecordingStore, type SpeechSpan } from "@inborn/core";

/** The speech models read about half a minute at a time; the cut lands in the quietest moment of the last few seconds. */
export const SLICE_MIN_MS = 20_000;
export const SLICE_MAX_MS = 29_000;
/** Below this nothing was said near the microphone, and a speech model asked anyway invents words. */
const SILENT_PEAK_DB = -48;
/** The language is settled once this many slices in a row were heard in it; one slice of small talk is not enough. */
const SAME_LANGUAGE = 2;

export interface Heard {
  segments: HeardSegment[];
  speech: SpeechSpan[];
  /** ISO 639-1, null when the engine does not say. */
  language: string | null;
}

export interface Ears {
  /** Speech in a slice; empty when nobody spoke. */
  speech(path: string): Promise<SpeechSpan[]>;
  /** Asked before `hear` by a listener that cannot tell the language itself; null when `hear` will tell. */
  tongue(path: string, signal: AbortSignal): Promise<{ language: string; sure: boolean } | null>;
  /** Whether a long pause inside a slice can make it stop there and lose the rest without a word. */
  stopsAtPauses(language: string | null): boolean;
  /** Rejects soon after `signal` aborts. */
  hear(path: string, language: string | null, speech: SpeechSpan[], signal: AbortSignal): Promise<Heard>;
}

export interface Slice {
  path: string;
  endMs: number;
  peakDb: number;
}

export interface ScribeOptions {
  recording: Pick<Recording, "id" | "transcribedMs" | "language">;
  store: Pick<RecordingStore, "commitLines" | "lastLine">;
  ears: Ears;
  /** The next stretch of audio, or null when there is not enough of it yet (live) or none left. */
  slice(fromMs: number, minMs: number, maxMs: number, last: boolean): Promise<Slice | null>;
  /** True while the microphone still adds to this recording. */
  live(): boolean;
  /** Resolves once the recording has reached `untilMs`, ended, or the run was aborted. */
  more(untilMs: number): Promise<void>;
  /** Audio past this waits for Premium; read again for every slice, so a purchase takes effect in the middle. */
  limitMs(): number | null;
  /** What was heard, spelled for this reader: their Chinese characters, the names and terms they taught Inborn. */
  spell?(text: string, language: string | null): string;
  signal: AbortSignal;
  onProgress(transcribedMs: number): void;
}

/**
 * Audio → lines, one slice at a time. Each slice's lines and the mark of how far they reach land in one transaction, so
 * a phone that kills the app costs at most one slice. Returns where it stopped.
 */
export async function transcribe(o: ScribeOptions): Promise<number> {
  const { id } = o.recording;
  let at = o.recording.transcribedMs;
  let language = o.recording.language;
  let guess: string | null = null;
  let same = 0;
  let judgedTo = 0;
  let last = await o.store.lastLine(id);
  while (!o.signal.aborted) {
    const limit = o.limitMs();
    if (limit !== null && at >= limit) break;
    const live = o.live();
    let slice = await o.slice(at, SLICE_MIN_MS, SLICE_MAX_MS, !live);
    if (!slice) {
      if (!live) break;
      await o.more(at + SLICE_MAX_MS);
      continue;
    }
    let asked = slice.endMs;
    let speech = slice.peakDb < SILENT_PEAK_DB ? [] : await o.ears.speech(slice.path);
    if (o.signal.aborted) break;
    /* Asked of the whole slice: a few words before a pause are not enough to tell a language by. */
    const told = language || !speech.length ? null : await o.ears.tongue(slice.path, o.signal);
    if (o.signal.aborted) break;
    const tongue = language ?? told?.language ?? null;
    const pause = o.ears.stopsAtPauses(tongue) ? pauseIn(speech) : null;
    const first = pause === null ? null : await o.slice(at, pause, pause, !live);
    if (first) {
      slice = first;
      speech = speech.filter((s) => s.startMs < first.endMs - at);
      if (!told) asked = first.endMs;
    }
    const heard = speech.length ? await o.ears.hear(slice.path, tongue, speech, o.signal) : null;
    if (o.signal.aborted) break;
    const sure = told ? told.sure && told.language : heard?.language;
    /* After a cut the next slice holds much of the same sound: one opinion, not two. */
    if (sure && !language && at >= judgedTo) {
      same = sure === guess ? same + 1 : 1;
      guess = sure;
      judgedTo = asked;
      if (same >= SAME_LANGUAGE) language = guess;
    }
    const said = heard ? linesFromSlice(heard.segments, at, heard.speech) : [];
    const spoken = heard?.language ?? tongue;
    const lines = appendLines(last, o.spell ? said.map((l) => ({ ...l, text: o.spell!(l.text, spoken) })) : said);
    at = slice.endMs;
    await o.store.commitLines(id, lines, at, language);
    last = lines[lines.length - 1] ?? last;
    o.onProgress(at);
  }
  /* A recording shorter than two slices never settled its language; what was heard is still better than nothing. */
  if (!o.signal.aborted && !language && guess) await o.store.commitLines(id, [], at, guess);
  return at;
}
