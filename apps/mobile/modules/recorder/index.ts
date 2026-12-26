import { requireOptionalNativeModule } from "expo";

/** A recording ends by itself when the free space falls below this, while it can still be saved. */
export const MIN_FREE_BYTES = 40 * 1024 * 1024;
/** Below this neither a recording nor an import starts (ERR_SPACE). */
export const START_FREE_BYTES = 2 * MIN_FREE_BYTES;

export interface RecorderState {
  state: "idle" | "recording" | "paused";
  path: string | null;
  durationMs: number;
  /** Another app (a phone call) holds the microphone, so what is being kept right now is silence. */
  silenced: boolean;
  /**
   * How much of this recording went by that way so far, in ms; still there after it ended. On Android that stretch is
   * silence inside the file, on iOS it is missing from the file.
   */
  silencedMs?: number;
  /** Set when a recording ended without the user: the phone ran out of space, or the microphone stopped answering. */
  endedBy: "space" | "microphone" | null;
}

/** What the system notification says; the module has no language of its own. */
export interface RecorderWords {
  channel: string;
  recording: string;
  /** Said instead of `recording` while another app holds the microphone; without it `recording` stays. */
  silenced?: string;
  paused: string;
  working: string;
  pause: string;
  resume: string;
  stop: string;
}

export interface AudioSlice {
  endMs: number;
  /** The loudest 20 ms of the piece, so a single quiet word is enough to raise it. */
  peakDb: number;
}

export interface PlayerState {
  positionMs: number;
  durationMs: number;
  playing: boolean;
  error?: string;
}

interface Events {
  onLevel: { db: number; durationMs: number };
  onState: RecorderState;
  onPlayer: PlayerState;
  onImport: { share: number };
  /** Android only: the writing-out has to stop until the app is opened again. Stop was pressed on the notification, or the system ended the service. */
  onStopWork: void;
}

interface NativeRecorder {
  state(): RecorderState;
  /** Rejects with ERR_SPACE, ERR_MICROPHONE or ERR_BUSY; the microphone permission is asked for before this. */
  start(path: string, words: RecorderWords): Promise<void>;
  pause(): void;
  resume(): void;
  /** Resolves once the last buffer is on disk. */
  stop(): Promise<RecorderState>;
  setWorking(on: boolean, words: RecorderWords | null): Promise<boolean>;
  /**
   * After a crash: puts the header right and resolves with the length in ms, 0 for a file nothing was spoken into.
   * Rejects when the file could not be read or put right now; it is left as it is, so keep it and try again later.
   */
  repair(path: string): Promise<number>;
  slice(path: string, fromMs: number, minMs: number, maxMs: number, last: boolean, out: string): Promise<AudioSlice | null>;
  peaks(path: string, count: number): Promise<number[]>;
  compress(wav: string, m4a: string): Promise<void>;
  /**
   * Any audio or video file the system can decode → 16 kHz mono WAV; resolves with its length in ms and reports onImport.
   * Rejects with ERR_NO_AUDIO, ERR_CANCELLED, ERR_IMPORT, or ERR_SPACE when it would leave less than START_FREE_BYTES;
   * nothing is left behind then.
   */
  importMedia(uri: string, wav: string): Promise<number>;
  cancelImport(): void;
  /** The same for a recording that is already ours: no events, and neither of the two cancels stops the other's work. */
  decode(path: string, wav: string): Promise<number>;
  cancelDecode(): void;
  play(path: string, fromMs: number | null): void;
  pausePlayer(): void;
  seek(ms: number): void;
  setSpeed(rate: number): void;
  closePlayer(): void;
  addListener<K extends keyof Events>(event: K, listener: (e: Events[K]) => void): { remove(): void };
}

/**
 * Recording that belongs to the phone, not to the screen: on Android a foreground service, on iOS a background audio
 * session. Audio is 16 kHz mono WAV while it is being written out and .m4a afterwards. Null on the web.
 */
export const recorder = requireOptionalNativeModule<NativeRecorder>("Recorder");

export function onRecorder<K extends keyof Events>(event: K, listener: (e: Events[K]) => void): () => void {
  const sub = recorder?.addListener(event, listener);
  return () => sub?.remove();
}
