
/** One inference interface for every platform (spec §5.2). No implementation here may touch the network. */
export type EngineId = "llama.rn" | "litert-lm" | "apple-fm" | "wllama" | "tauri" | "chrome-nano" | "null";

export interface ModelRef {
  /** Catalog id, e.g. "instant" */
  id: string;
  /** Absolute path or platform URI of the GGUF (or the built-in engine marker) */
  uri: string;
  /** Jinja chat template comes from the GGUF and is validated by the catalog; never guessed. */
  chatTemplate?: string;
}

export interface Capabilities {
  tools: boolean;
  maxContext: number;
  /** Honours `GenOpts.continueFrom` (F443); without it the chat sends Continue as a user turn. */
  continuation?: boolean;
  /** Honours `GenOpts.maxTokens: 0`. */
  readsAhead?: boolean;
  /** A paper of up to this many tokens is read whole before a question about it; without it only the lines that match the question are. */
  paperTokens?: number;
}

export interface LoadOptions {
  nCtx: number;
  gpuLayers?: number;
  threads?: number;
}

export interface Session {
  model: ModelRef;
  nCtx: number;
}

export type Role = "system" | "user" | "assistant" | "tool";
export interface Message {
  role: Role;
  content: string;
}

/** The assistant turn Continue resumes (F443): the answer on screen and the reasoning written before it. */
export interface ContinueFrom {
  text: string;
  reasoning?: string;
}

/** Whether `messages` say all of `opening` first; the last message may go on where it ends. */
export const opensWith = (messages: readonly Message[], opening: readonly Message[]): boolean =>
  messages.length === opening.length &&
  opening.every((o, i) => o.role === messages[i]!.role && (i < opening.length - 1 ? o.content === messages[i]!.content : messages[i]!.content.startsWith(o.content)));

export interface GenOpts {
  /** 0 yields nothing: the messages are only read, and a request that opens with the same words goes on from there. */
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  /** llama.cpp repeat penalty and its look-back in tokens; `sampling()` fills the shared defaults. */
  repeatPenalty?: number;
  repeatLastN?: number;
  /** DRY strength and the presence/frequency penalties (F414); absent means off, and only the loop retry sets them. */
  dryMultiplier?: number;
  presencePenalty?: number;
  frequencyPenalty?: number;
  stop?: string[];
  /** When false the model is asked not to emit reasoning tokens (Qwen "thinking" off). */
  reasoning?: boolean;
  /** Threads for this answer (device guard, spec §6.5); engines that fix threads at load apply it on the next load. */
  threads?: number;
  /** The reply must be JSON of this shape (JSON Schema); engines without grammar support ignore it, so callers still parse with care. */
  schema?: Record<string, unknown>;
  /** Nobody is watching this reply (notes of a recording): it steps aside for an answer someone waits for, and runs on behind a closed app. */
  background?: boolean;
  /** Continue after Stop (F443): `messages` end with the user's turn; the assistant turn opens with this and generation goes on inside it. */
  continueFrom?: ContinueFrom;
}

export interface Usage {
  promptTokens: number;
  completionTokens: number;
  ttftMs: number;
  tokPerSec: number;
  /** Bytes that left the device while this answer was written; absent where they could not be counted. */
  sentBytes?: number;
}

export interface ToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

export interface Delta {
  text?: string;
  reasoning?: string;
  toolCall?: ToolCall;
  done?: Usage;
}

export interface Stats {
  tokPerSec: number;
  ttftMs: number;
  ctxUsed: number;
  memMB: number;
}

export interface LocalLM {
  readonly id: EngineId;
  capabilities(): Capabilities;
  load(model: ModelRef, opts: LoadOptions): Promise<Session>;
  unload(): Promise<void>;
  generate(session: Session, messages: Message[], opts: GenOpts, signal: AbortSignal): AsyncIterable<Delta>;
  stats(): Stats;
  /** False when a crash while `model` starts is no sign of a broken file, because the next start takes another way. */
  blamesFile?(model: ModelRef): boolean;
}
