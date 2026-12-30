import { Platform } from "react-native";
import { getLocales } from "expo-localization";
import { initLlama, type LlamaContext } from "llama.rn";
import { initWhisper, initWhisperVad, type WhisperContext, type WhisperVadContext } from "whisper.rn/index";
import type { SpeechSpan } from "@inborn/core";
import { stopUntilEnded } from "../lib/stopUntilEnded";
import { getVault } from "../vault/store";
import type { Ears, Heard } from "./scribe";
import { BASE_FILE, COHERE_ENCODER, COHERE_ID, COHERE_LANGUAGES, VAD_FILE, WHISPER_SMALL_ID, believable } from "./speechModels";

const GPU = Platform.OS === "ios";
const THREADS = 4;
/** Room for about twice the fastest speech: a listener that misses its own end would otherwise write until its memory is full. */
export const tokensFor = (soundMs: number): number => 32 + Math.ceil((soundMs / 1000) * 12);

const fileUri = (path: string) => (path.startsWith("file://") ? path : `file://${path}`);

const installed = (id: string): string | null => {
  const s = getVault().state(id);
  return s.kind === "ready" ? s.path : null;
};

type Transcribing<R> = { stop(): Promise<void>; promise: Promise<R> };

/** One model in memory at a time: loaded when first needed, replaced when a better one arrives, never released under a running call. */
class Slot<T extends { release(): Promise<void> }> {
  private held: { key: string; ctx: T } | null = null;
  private last: Promise<unknown> = Promise.resolve();

  use<R>(key: string, load: () => Promise<T>, run: (ctx: T) => Promise<R>): Promise<R> {
    return this.next(async () => {
      if (this.held?.key !== key) {
        await this.drop();
        this.held = { key, ctx: await load() };
      }
      return run(this.held.ctx);
    });
  }

  free(): Promise<void> {
    return this.next(() => this.drop());
  }

  private async drop(): Promise<void> {
    const was = this.held;
    this.held = null;
    await was?.ctx.release();
  }

  private next<R>(fn: () => Promise<R>): Promise<R> {
    const mine = this.last.then(fn);
    this.last = mine.catch(() => undefined);
    return mine;
  }
}

const stopIfAborted = (signal: AbortSignal): void => {
  if (signal.aborted) throw new Error("listening stopped");
};

async function finished<R>(run: Transcribing<R>, signal: AbortSignal): Promise<R> {
  /* llama.rn's stop gives nothing back, though its type promises a promise. */
  const ended = stopUntilEnded(signal, () => void Promise.resolve(run.stop()).catch(() => undefined));
  try {
    return await run.promise;
  } finally {
    ended();
    stopIfAborted(signal);
  }
}

/** A language nobody here would speak was misheard: the phone's own is the better guess. */
function judged(language: string): { language: string; sure: boolean } {
  const phone = getLocales().flatMap((l) => l.languageCode ?? []);
  return phone[0] && !believable(language, phone) ? { language: phone[0], sure: false } : { language, sure: true };
}

const spansOf = (segments: { text: string; t0: number; t1: number }[]) => segments.map((s) => ({ text: s.text, startMs: s.t0 * 10, endMs: s.t1 * 10 }));

async function openCohere(decoder: string): Promise<LlamaContext> {
  const ctx = await initLlama({ model: decoder, n_ctx: 2048, n_threads: THREADS, cpu_strict: false, n_gpu_layers: GPU ? 99 : 0, ctx_shift: false });
  /* On iPhones before the A14 the library turns the GPU down for the first file only; the second one on it ends the app. */
  const whole = await ctx.initMultimodal({ path: decoder.replace(/[^/]+$/, COHERE_ENCODER), use_gpu: GPU && ctx.gpu }).catch(() => false);
  if (whole) return ctx;
  await ctx.release();
  throw new Error("the listener's second file did not load");
}

class PhoneEars implements Ears {
  private readonly vad = new Slot<WhisperVadContext>();
  private readonly whisper = new Slot<WhisperContext>();
  private readonly cohere = new Slot<LlamaContext>();

  async speech(path: string): Promise<SpeechSpan[]> {
    const spans = await this.vad.use(
      VAD_FILE,
      () => initWhisperVad({ filePath: VAD_FILE, isBundleAsset: true, useGpu: false, nThreads: 2 }),
      (vad) => vad.detectSpeech(fileUri(path), { threshold: 0.4, minSpeechDurationMs: 200, minSilenceDurationMs: 200, speechPadMs: 60 }),
    );
    /* whisper.cpp counts in hundredths of a second. */
    return spans.map((s) => ({ startMs: s.t0 * 10, endMs: s.t1 * 10 }));
  }

  /** Cohere does not say which language it heard, so the small model listens first until the language is settled. */
  async tongue(path: string, signal: AbortSignal): Promise<{ language: string; sure: boolean } | null> {
    if (!installed(COHERE_ID)) return null;
    const { language } = await this.hearWhisper(path, null, signal);
    return language ? judged(language) : null;
  }

  stopsAtPauses(language: string | null): boolean {
    return !!language && COHERE_LANGUAGES.has(language) && !!installed(COHERE_ID);
  }

  async hear(path: string, language: string | null, speech: SpeechSpan[], signal: AbortSignal): Promise<Heard> {
    const cohere = installed(COHERE_ID);
    if (language && cohere && COHERE_LANGUAGES.has(language)) return { segments: await this.hearCohere(cohere, path, language, speech, signal), speech, language };
    const heard = await this.hearWhisper(path, language, signal);
    const told = !language && heard.language ? judged(heard.language) : null;
    /* Heard again in the phone's language, and left out of the count that settles it (scribe.ts). */
    if (told && !told.sure) return { ...(await this.hear(path, told.language, speech, signal)), language: null };
    return { ...heard, speech };
  }

  private hearWhisper(path: string, language: string | null, signal: AbortSignal): Promise<Omit<Heard, "speech">> {
    const small = installed(WHISPER_SMALL_ID);
    return this.whisper.use(
      small ?? BASE_FILE,
      () => {
        stopIfAborted(signal);
        return initWhisper({ filePath: small ?? BASE_FILE, isBundleAsset: !small, useGpu: GPU, useCoreMLIos: false });
      },
      async (ctx) => {
        stopIfAborted(signal);
        const r = await finished(ctx.transcribe(fileUri(path), { language: language ?? "auto", maxThreads: THREADS, temperature: 0, beamSize: 1 }), signal);
        return { segments: spansOf(r.segments), language: r.language || null };
      },
    );
  }

  private async hearCohere(model: string, path: string, language: string, speech: SpeechSpan[], signal: AbortSignal): Promise<Heard["segments"]> {
    /* A phone has no room for two speech models. */
    await this.whisper.free();
    return this.cohere.use(
      model,
      () => {
        stopIfAborted(signal);
        return openCohere(model);
      },
      async (ctx) => {
        stopIfAborted(signal);
        const { completionParams } = await ctx.getFormattedASRCompletion({ audio: fileUri(path), language });
        stopIfAborted(signal);
        /* No word-by-word callback: with one, the engine parses the whole text again after every word. */
        const promise = ctx.completion({ ...completionParams, temperature: 0, n_predict: tokensFor(speech[speech.length - 1]!.endMs) });
        const text = (await finished({ stop: () => ctx.stopCompletion(), promise }, signal)).content.trim();
        /* One piece without times of its own: linesFromSlice places its sentences by the speech around them. */
        return text ? [{ text, startMs: speech[0]!.startMs, endMs: speech[speech.length - 1]!.endMs }] : [];
      },
    );
  }

  /** Waits for a call that is still running, so abort it first. */
  async free(): Promise<void> {
    await Promise.all([this.vad.free(), this.whisper.free(), this.cohere.free()]);
  }
}

let ears: PhoneEars | null = null;
export const getEars = (): PhoneEars => (ears ??= new PhoneEars());
