import { Platform } from "react-native";
import { getLocales } from "expo-localization";
import { initParakeet, initWhisper, initWhisperVad, type ParakeetContext, type WhisperContext, type WhisperVadContext } from "whisper.rn/index";
import type { SpeechSpan } from "@inborn/core";
import { getVault } from "../vault/store";
import type { Ears, Heard } from "./scribe";
import { BASE_FILE, PARAKEET_ID, PARAKEET_LANGUAGES, VAD_FILE, WHISPER_SMALL_ID, believable } from "./speechModels";

const GPU = Platform.OS === "ios";
const THREADS = 4;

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
  const stop = () => void run.stop().catch(() => undefined);
  signal.addEventListener("abort", stop, { once: true });
  try {
    return await run.promise;
  } finally {
    signal.removeEventListener("abort", stop);
    stopIfAborted(signal);
  }
}

const spansOf = (segments: { text: string; t0: number; t1: number }[]) => segments.map((s) => ({ text: s.text, startMs: s.t0 * 10, endMs: s.t1 * 10 }));

class PhoneEars implements Ears {
  private readonly vad = new Slot<WhisperVadContext>();
  private readonly whisper = new Slot<WhisperContext>();
  private readonly parakeet = new Slot<ParakeetContext>();

  async speech(path: string): Promise<SpeechSpan[]> {
    const spans = await this.vad.use(
      VAD_FILE,
      () => initWhisperVad({ filePath: VAD_FILE, isBundleAsset: true, useGpu: false, nThreads: 2 }),
      (vad) => vad.detectSpeech(fileUri(path), { threshold: 0.4, minSpeechDurationMs: 200, minSilenceDurationMs: 200, speechPadMs: 60 }),
    );
    /* whisper.cpp counts in hundredths of a second. */
    return spans.map((s) => ({ startMs: s.t0 * 10, endMs: s.t1 * 10 }));
  }

  /**
   * Parakeet makes about a third of Whisper base's mistakes across a meeting table but does not say which language it
   * heard, so the small model listens first until the language is settled. Nor can it be told one: where it heard the
   * wrong language, Whisper writes the one the person chose.
   */
  async hear(path: string, language: string | null, speech: SpeechSpan[], signal: AbortSignal, chosen = false): Promise<Heard> {
    const parakeet = installed(PARAKEET_ID);
    if (language && !chosen && parakeet && PARAKEET_LANGUAGES.has(language)) return { segments: await this.hearParakeet(parakeet, path, signal), speech, language };
    const heard = await this.hearWhisper(path, language, signal);
    const phone = getLocales().flatMap((l) => l.languageCode ?? []);
    /* Heard again in the phone's language, and left out of the count that settles it (scribe.ts). */
    if (!language && phone[0] && heard.language && !believable(heard.language, phone)) return { ...(await this.hear(path, phone[0], speech, signal)), language: null };
    if (!language && parakeet && heard.language && PARAKEET_LANGUAGES.has(heard.language)) return { segments: await this.hearParakeet(parakeet, path, signal), speech, language: heard.language };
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

  private async hearParakeet(model: string, path: string, signal: AbortSignal): Promise<Heard["segments"]> {
    /* A phone has no room for two speech models. */
    await this.whisper.free();
    return this.parakeet.use(
      model,
      () => {
        stopIfAborted(signal);
        return initParakeet({ filePath: model, useGpu: GPU });
      },
      async (ctx) => {
        stopIfAborted(signal);
        return spansOf((await finished(ctx.transcribe(fileUri(path), { maxThreads: THREADS }), signal)).segments);
      },
    );
  }

  /** Waits for a call that is still running, so abort it first. */
  async free(): Promise<void> {
    await Promise.all([this.vad.free(), this.whisper.free(), this.parakeet.free()]);
  }
}

let ears: PhoneEars | null = null;
export const getEars = (): PhoneEars => (ears ??= new PhoneEars());
