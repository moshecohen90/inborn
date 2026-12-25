import { requireOptionalNativeModule } from "expo";

export interface RecorderState {
  state: "idle" | "recording" | "paused";
  path: string | null;
  durationMs: number;
  /** Another app (a phone call) holds the microphone, so what is being kept right now is silence. */
  silenced: boolean;
  /** Set when a recording ended without the user: the phone ran out of space, or the microphone stopped answering. */
  endedBy: "space" | "microphone" | null;
}

/** What the system notification says; the module has no language of its own. */
export interface RecorderWords {
  channel: string;
  recording: string;
  paused: string;
  working: string;
  pause: string;
  resume: string;
  stop: string;
}

export interface AudioSlice {
  endMs: number;
  peakDb: number;
  floorDb: number;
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
  /** Android only: Stop was pressed on the notification while a recording was being written out. */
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
  /** Any audio or video file the system can decode → 16 kHz mono WAV. Rejects with ERR_NO_AUDIO, ERR_CANCELLED, ERR_IMPORT. */
  importMedia(uri: string, wav: string): Promise<number>;
  cancelImport(): void;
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
