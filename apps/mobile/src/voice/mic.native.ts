import LiveAudioStream from "@fugood/react-native-audio-pcm-stream";
import { Paths } from "expo-file-system";
import { Platform } from "react-native";
import { micShouldStart, micShouldStop, nextMicState, rmsDb, serialQueue, type MicSessionState } from "@inborn/core";

/** whisper.cpp wants 16 kHz mono; Android's VOICE_RECOGNITION source (6) skips the OS's music-oriented processing. */
export const SAMPLE_RATE = 16_000;
const FRAME_SAMPLES = 1600; // 100 ms
const MAX_BUFFER_MS = 35_000;

export interface MicFrame {
  samples: Int16Array;
  at: number;
}

export interface MicOptions {
  onFrame?: (frame: MicFrame, levelDb: number) => void;
  onError?: (message: string) => void;
}

let listeners = 0;
/* The native module owns one global recorder and its `stop` only resolves once the reader thread released it: every
   start and stop of every MicRecorder queues here, so a restart can never overlap the previous teardown (QA F35). */
const queue = serialQueue();

/* base64 → bytes without Buffer (Hermes has atob). */
function decodeBase64(b64: string): Uint8Array {
  const bin = globalThis.atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * One microphone owner at a time: PCM16 frames from the device, kept in a ring of `MAX_BUFFER_MS`, handed out as
 * Float32 for whisper. The stream module is a singleton, so this class serialises access to it.
 */
export class MicRecorder {
  /** The recorder that currently owns the microphone stream. */
  static current: MicRecorder | null = null;
  private frames: MicFrame[] = [];
  private running = false;
  private state: MicSessionState = "idle";
  private startedAt = 0;

  constructor(private readonly opts: MicOptions = {}) {}

  async start(): Promise<void> {
    return queue(() => this.openMic());
  }

  private async openMic(): Promise<void> {
    const other = MicRecorder.current;
    if (other && other !== this) await other.closeMic();
    if (!micShouldStart(this.state)) return;
    this.state = nextMicState(this.state, "start");
    MicRecorder.current = this;
    this.frames = [];
    this.startedAt = Date.now();
    try {
      await LiveAudioStream.init({
        sampleRate: SAMPLE_RATE,
        channels: 1,
        bitsPerSample: 16,
        audioSource: Platform.OS === "android" ? 6 : undefined,
        bufferSize: FRAME_SAMPLES * 2,
        /* The module insists on a wav path; the file is never read and lives in the cache. */
        wavFile: `${Paths.cache.uri.replace(/^file:\/\//, "")}/mic-${Date.now()}.wav`,
      } as Parameters<typeof LiveAudioStream.init>[0]);
      if (!listeners++) LiveAudioStream.on("data", onData);
      this.running = true;
      await LiveAudioStream.start();
    } catch (e: unknown) {
      this.state = nextMicState(this.state, "failed");
      this.running = false;
      if (MicRecorder.current === this) MicRecorder.current = null;
      throw e;
    }
    this.state = nextMicState(this.state, "started");
  }

  /** Called by the module-level data listener; frames go to the current owner only. */
  push(bytes: Uint8Array): void {
    if (!this.running) return;
    const samples = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    const frame = { samples: Int16Array.from(samples), at: Date.now() };
    this.frames.push(frame);
    const limit = frame.at - MAX_BUFFER_MS;
    while (this.frames.length && this.frames[0]!.at < limit) this.frames.shift();
    this.opts.onFrame?.(frame, rmsDb(frame.samples));
  }

  isRunning(): boolean {
    return this.running;
  }

  /** Stops the microphone and waits for the native side to release it; the buffered audio stays readable through `take()`. */
  async stop(): Promise<void> {
    return queue(() => this.closeMic());
  }

  private async closeMic(): Promise<void> {
    if (!micShouldStop(this.state)) return;
    this.state = nextMicState(this.state, "stop");
    this.running = false;
    try {
      await LiveAudioStream.stop();
    } catch (e: unknown) {
      this.opts.onError?.(e instanceof Error ? e.message : String(e));
    }
    this.state = nextMicState(this.state, "stopped");
    if (MicRecorder.current === this) MicRecorder.current = null;
  }

  /** Float32 PCM of everything since `fromMs` (wall clock) and its duration; clears nothing. */
  take(fromMs = 0): { samples: Float32Array; ms: number } {
    const picked = this.frames.filter((f) => f.at >= fromMs);
    const total = picked.reduce((n, f) => n + f.samples.length, 0);
    const out = new Float32Array(total);
    let at = 0;
    for (const f of picked) {
      for (let i = 0; i < f.samples.length; i++) out[at + i] = f.samples[i]! / 32768;
      at += f.samples.length;
    }
    return { samples: out, ms: Math.round((total * 1000) / SAMPLE_RATE) };
  }

  /** Drops frames older than `beforeMs` (after an utterance was consumed). */
  drop(beforeMs: number): void {
    this.frames = this.frames.filter((f) => f.at >= beforeMs);
  }

  elapsedMs(): number {
    return Date.now() - this.startedAt;
  }

  release(): void {
    this.frames = [];
  }
}

function onData(b64: string): void {
  const owner = MicRecorder.current;
  if (!owner) return;
  try {
    owner.push(decodeBase64(b64));
  } catch (e: unknown) {
    console.warn("[voice] mic frame", e);
  }
}

export const micAvailable = (): boolean => true;
