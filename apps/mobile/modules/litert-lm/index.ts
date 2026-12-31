import { requireOptionalNativeModule } from "expo";

export interface LiteRtLoad {
  gpu: boolean;
  nCtx: number;
  threads?: number;
  cache: string;
}

export interface LiteRtOpen {
  talk: boolean;
  json: boolean;
  temperature: number;
  topP: number;
  topK: number;
  seed: number;
}

export interface LiteRtWrite {
  maxTokens: number;
  repeatPenalty?: number;
  repeatLastN?: number;
  presencePenalty?: number;
  frequencyPenalty?: number;
  schema?: string;
}

export interface LiteRtReply {
  reason: "stop" | "length" | "cancelled";
  promptTokens: number;
  tokens: number;
  ttftMs: number;
  tokPerSec: number;
}

/** Google's LiteRT-LM, one call at a time (LiteRtLmModule.kt). Text goes in exactly as given: the turns of the prompt are the caller's. */
export interface NativeLiteRtLm {
  readonly version: string;
  /** This phone and its system build; a system update makes it another phone. */
  readonly phone: string;
  readonly pid: number;
  /** Resolves with the milliseconds it took. */
  load(path: string, opts: LiteRtLoad): Promise<number>;
  unload(): Promise<void>;
  open(id: string, opts: LiteRtOpen): Promise<void>;
  copy(from: string, to: string): Promise<void>;
  close(id: string): Promise<void>;
  /** Resolves with the tokens read; only for what was opened without `talk`. */
  read(id: string, text: string): Promise<number>;
  write(id: string, text: string, opts: LiteRtWrite): Promise<LiteRtReply>;
  stop(): void;
  memory(): Promise<{ freeMB: number; appMB: number; low: boolean }>;
  recall(key: string): string | null;
  remember(key: string, value: string | null): boolean;
  exitReason(pid: number): number | null;
  clearCache(keep: string | null): Promise<number>;
  /** The licence and third-party notices of one engine package, about two million characters. */
  notice(name: string): Promise<string>;
  addListener(event: "onText", listener: (e: { id: string; text: string }) => void): { remove(): void };
}

/** Null on every platform but Android. */
export const liteRtLm = requireOptionalNativeModule<NativeLiteRtLm>("LiteRtLm");
