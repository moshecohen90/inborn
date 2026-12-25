/* wllama's package "main" points at its TypeScript sources; esm/ carries the built JS plus .d.ts. */
import { LoggerWithoutDebug, LogLevel, Wllama } from "@wllama/wllama/esm/index.js";
import type { ChatCompletionChunk, ChatCompletionMessage, ChatCompletionParams } from "@wllama/wllama/esm/index.js";
import { ANSWER_CEILING, prefillText, sampling, type Capabilities, type Delta, type GenOpts, type LoadOptions, type LocalLM, type Message, type ModelRef, type Session, type Stats } from "@inborn/core";
import { fileOfUri, modelFile } from "../web/opfs";

/* Copied out of node_modules by `pnpm wasm` (apps/mobile/package.json): always our origin, never a CDN. */
const WASM_PATHS = { default: "/wllama/wllama.wasm" };
const COMPAT_PATHS = { worker: "/wllama/compat/wllama.js", wasm: "/wllama/compat/wllama.wasm" };

/** llama-server streams Qwen "thinking" as reasoning_content, which wllama's chunk type leaves out. */
/** llama-server's sampler fields the wasm reads (F414). */
interface ServerSampling {
  dry_multiplier: number;
  dry_base: number;
  dry_allowed_length: number;
  dry_penalty_last_n: number;
  dry_sequence_breakers: string[];
  presence_penalty: number;
  frequency_penalty: number;
}

type ChunkDelta = ChatCompletionChunk["choices"][number]["delta"] & { reasoning_content?: string | null };
type GpuNavigator = Navigator & { gpu?: { requestAdapter(): Promise<unknown | null> } };
type MemoryPerformance = Performance & { measureUserAgentSpecificMemory?: () => Promise<{ bytes: number }> };

/* WASM threads need SharedArrayBuffer, which the browser only hands out under COOP/COEP (spec §4.4); wllama fixes the count at load, so GenOpts.threads waits for the next load. */
const threadCount = (requested: number | undefined): number =>
  globalThis.crossOriginIsolated ? Math.max(1, requested ?? Math.floor((navigator.hardwareConcurrency || 2) / 2)) : 1;

async function gpuLayers(requested: number | undefined): Promise<number> {
  const gpu = (navigator as GpuNavigator).gpu;
  if (requested === 0 || !gpu) return 0;
  const adapter = await Promise.race([gpu.requestAdapter(), new Promise<null>((r) => setTimeout(() => r(null), 3000))]).catch(() => null);
  return adapter ? (requested ?? 99) : 0;
}

function toWllamaMessage(m: Message): ChatCompletionMessage {
  if (m.role === "tool") throw new Error("tool messages need tool calling, which the web tier does not support");
  return { role: m.role, content: m.content };
}

const isAbort = (e: unknown): boolean => e instanceof Error && e.name === "AbortError";

/** wllama adapter (llama.cpp in WebAssembly, WebGPU when the browser has an adapter). Loads the GGUF from our own origin only. */
export class WllamaLM implements LocalLM {
  readonly id = "wllama" as const;
  private wllama: Wllama | null = null;
  private session: Session | null = null;
  private last: Stats = { tokPerSec: 0, ttftMs: 0, ctxUsed: 0, memMB: 0 };
  /** Timings of the last load, for the headless measurement (round 105). */
  devInfo: Record<string, unknown> = {};

  capabilities(): Capabilities {
    return { tools: false, maxContext: this.session?.nCtx ?? 4096, continuation: true };
  }

  private async start(model: ModelRef, opts: LoadOptions): Promise<Wllama> {
    const started = performance.now();
    const layers = await gpuLayers(opts.gpuLayers);
    const wllama = new Wllama(WASM_PATHS, { logger: LoggerWithoutDebug, allowOffline: true });
    wllama.setCompat(COMPAT_PATHS);
    const params = { n_ctx: opts.nCtx, n_threads: threadCount(opts.threads), n_gpu_layers: layers, jinja: true, chat_template: model.chatTemplate, log_level: LogLevel.WARN };
    const opfs = fileOfUri(model.uri);
    /* opfs:// is the delivered GGUF on this device (src/web/opfs.ts): no network, wllama reads the File in slices. */
    if (opfs) await wllama.loadModel([await modelFile(opfs)], params);
    else await wllama.loadModelFromUrl(model.uri, params);
    const ms = Math.round(performance.now() - started);
    this.devInfo = { ...this.devInfo, loadMs: ms, gpuLayers: layers, threads: wllama.getNumThreads() };
    console.info(
      `[wllama] loaded ${model.id} in ${ms} ms · threads=${wllama.getNumThreads()} isolated=${globalThis.crossOriginIsolated} gpuLayers=${layers} nCtx=${opts.nCtx} libllama=${Wllama.getLibllamaVersion()}`,
    );
    return wllama;
  }

  async load(model: ModelRef, opts: LoadOptions): Promise<Session> {
    await this.unload();
    this.wllama = await this.start(model, opts);
    this.session = { model, nCtx: opts.nCtx };
    return this.session;
  }

  async unload(): Promise<void> {
    const wllama = this.wllama;
    this.wllama = null;
    this.session = null;
    await wllama?.exit();
  }

  async *generate(session: Session, messages: Message[], opts: GenOpts, signal: AbortSignal): AsyncIterable<Delta> {
    const wllama = this.wllama;
    if (!wllama || session !== this.session) throw new Error("model not loaded");
    const started = performance.now();
    let ttft = 0;
    let tokPerSec = 0;
    let promptTokens = 0;
    let completionTokens = 0;
    let chunks = 0;
    let timings: { cache_n?: number; prompt_n?: number } | null = null;
    const sampler = sampling(opts);
    const wireMessages = messages.map(toWllamaMessage);
    /* F443: llama-server opens the assistant turn with this message (continue_final_message) and streams only what follows. */
    const cont = opts.continueFrom;
    if (cont) wireMessages.push({ role: "assistant", content: prefillText(cont.text), ...(cont.reasoning ? { reasoning_content: cont.reasoning } : {}) } as ChatCompletionMessage);
    /* The wasm server reads llama-server's names (repeat_penalty, dry_*, presence_penalty…); the typed penalty_* fields are ignored. */
    const request: ChatCompletionParams & { stream: true; stop?: string[]; repeat_penalty: number; repeat_last_n: number; continue_final_message?: boolean; add_generation_prompt?: boolean } & ServerSampling = {
      messages: wireMessages,
      stream: true,
      abortSignal: signal,
      max_tokens: opts.maxTokens ?? ANSWER_CEILING,
      temperature: sampler.temperature,
      top_p: sampler.topP,
      repeat_penalty: sampler.repeatPenalty,
      repeat_last_n: sampler.repeatLastN,
      dry_multiplier: sampler.dryMultiplier,
      dry_base: sampler.dryBase,
      dry_allowed_length: sampler.dryAllowedLength,
      dry_penalty_last_n: sampler.dryPenaltyLastN,
      dry_sequence_breakers: sampler.drySequenceBreakers,
      presence_penalty: sampler.presencePenalty,
      frequency_penalty: sampler.frequencyPenalty,
      stop: opts.stop,
      chat_template_kwargs: { enable_thinking: opts.reasoning ?? true },
      ...(cont ? { continue_final_message: true, add_generation_prompt: false } : {}),
    };
    try {
      for await (const chunk of await wllama.createChatCompletion(request)) {
        const delta = chunk.choices[0]?.delta as ChunkDelta | undefined;
        const reasoning = delta?.reasoning_content;
        const text = delta?.content;
        if (!ttft && (reasoning || text)) ttft = performance.now() - started;
        if (reasoning) yield { reasoning };
        if (text) {
          chunks++;
          yield { text };
        }
        if (chunk.usage) {
          promptTokens = chunk.usage.prompt_tokens;
          completionTokens = chunk.usage.completion_tokens;
        }
        if (chunk.timings) {
          tokPerSec = chunk.timings.predicted_per_second;
          timings = chunk.timings as { cache_n?: number; prompt_n?: number };
        }
      }
    } catch (e: unknown) {
      if (!isAbort(e)) throw e;
    }
    /* A stopped stream never gets the final usage/timings chunk; one streamed chunk is one token. */
    completionTokens ||= chunks;
    if (!tokPerSec && completionTokens) tokPerSec = (completionTokens * 1000) / Math.max(1, performance.now() - started - ttft);
    this.last = { tokPerSec, ttftMs: ttft, ctxUsed: promptTokens + completionTokens, memMB: this.last.memMB };
    /* Not behind a flag: the QA harness reads how much of a resumed turn the cache already held. */
    if (cont) console.info(`[wllama] continue · prefill=${cont.text.length} chars cached=${timings?.cache_n ?? "?"} evaluated=${timings?.prompt_n ?? "?"} ttft=${Math.round(ttft)} ms tokens=${completionTokens}`);
    this.measureMemory();
    yield { done: { promptTokens, completionTokens, ttftMs: ttft, tokPerSec } };
  }

  stats(): Stats {
    return this.last;
  }

  /* Only defined under cross-origin isolation; it settles late, so the value lands in the next stats() read. */
  private measureMemory(): void {
    (performance as MemoryPerformance).measureUserAgentSpecificMemory?.().then(
      (m) => (this.last = { ...this.last, memMB: Math.round(m.bytes / 1048576) }),
      () => undefined,
    );
  }
}
