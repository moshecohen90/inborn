import { Platform } from "react-native";
/* "whisper.rn/index": the package exports map has no "." entry, so the bare name does not resolve for TypeScript. */
import { initWhisper, type WhisperContext } from "whisper.rn/index";
import { bcp47FromWhisper, cleanTranscript } from "@inborn/core";
import { BASE_FILE } from "../recordings/speechModels";

export interface Transcription {
  text: string;
  /** BCP 47 when whisper's detected language is known, else undefined. */
  language?: string;
  whisperLanguage: string;
  ms: number;
}

export const whisperAvailable = (): boolean => true;

/** Dictating a message usually comes in bursts; after this long without one the model's memory goes back to the chat. */
const IDLE_MS = 60_000;

/** Dictation's speech model, the one that ships inside the app: loaded while the person speaks, released when idle. */
class WhisperEngine {
  private ctx: Promise<WhisperContext> | null = null;
  private idle: ReturnType<typeof setTimeout> | null = null;
  loadMs = 0;

  load(): Promise<WhisperContext> {
    if (this.idle) clearTimeout(this.idle);
    this.idle = null;
    if (this.ctx) return this.ctx;
    const started = Date.now();
    const ctx = initWhisper({ filePath: BASE_FILE, isBundleAsset: true, useGpu: Platform.OS === "ios", useCoreMLIos: false });
    this.ctx = ctx;
    ctx.then(
      () => (this.loadMs = Date.now() - started),
      () => (this.ctx = null),
    );
    return ctx;
  }

  /** Float32 mono 16 kHz PCM → text, language auto-detected. */
  async transcribe(samples: Float32Array, opts: { language?: string; signal?: AbortSignal } = {}): Promise<Transcription> {
    const ctx = await this.load();
    const started = Date.now();
    const buffer = samples.buffer.slice(samples.byteOffset, samples.byteOffset + samples.byteLength) as ArrayBuffer;
    const { stop, promise } = ctx.transcribeData(buffer, { language: opts.language ?? "auto", maxThreads: 4, temperature: 0, beamSize: 1 });
    const onAbort = () => void stop();
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    try {
      const r = await promise;
      return { text: cleanTranscript(r.result), whisperLanguage: r.language, language: bcp47FromWhisper(r.language), ms: Date.now() - started };
    } finally {
      opts.signal?.removeEventListener("abort", onAbort);
      this.rest();
    }
  }

  /** A WAV on disk (the dev proof); `file://` URIs are what whisper.rn expects. */
  async transcribeFile(uri: string, opts: { language?: string } = {}): Promise<Transcription> {
    const ctx = await this.load();
    const started = Date.now();
    try {
      const r = await ctx.transcribe(uri, { language: opts.language ?? "auto", maxThreads: 4, temperature: 0, beamSize: 1 }).promise;
      return { text: cleanTranscript(r.result), whisperLanguage: r.language, language: bcp47FromWhisper(r.language), ms: Date.now() - started };
    } finally {
      this.rest();
    }
  }

  /** Nothing more to hear for now: the memory is given back after `IDLE_MS`. */
  rest(): void {
    if (this.idle) clearTimeout(this.idle);
    this.idle = setTimeout(() => void this.unload(), IDLE_MS);
  }

  async unload(): Promise<void> {
    if (this.idle) clearTimeout(this.idle);
    this.idle = null;
    const ctx = this.ctx;
    this.ctx = null;
    await (await ctx?.catch(() => null))?.release();
  }
}

let engine: WhisperEngine | null = null;
export const getWhisper = (): WhisperEngine => (engine ??= new WhisperEngine());
