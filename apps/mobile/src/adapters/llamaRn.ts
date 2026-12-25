import { initLlama, type JinjaFormattedChatResult } from "llama.rn";
import { ANSWER_CEILING, continuationPrompt, pastPrefill, prefillText, sampling } from "@inborn/core";
import type { BenchTimings, Capabilities, Delta, GenOpts, LoadOptions, LocalLM, Message, ModelRef, Session, Stats } from "@inborn/core";

type Ctx = Awaited<ReturnType<typeof initLlama>>;

/** llama.rn adapter (iOS + Android GGUF). Streams through a small queue so the callback API becomes AsyncIterable. */
export class LlamaRnLM implements LocalLM {
  readonly id = "llama.rn" as const;
  private ctx: Ctx | null = null;
  private session: Session | null = null;
  private last: Stats = { tokPerSec: 0, ttftMs: 0, ctxUsed: 0, memMB: 0 };
  private inflight: Promise<unknown> | null = null;
  devInfo: Record<string, unknown> = {};

  capabilities(): Capabilities {
    return { tools: false, maxContext: this.session?.nCtx ?? 4096, continuation: true };
  }

  async load(model: ModelRef, opts: LoadOptions): Promise<Session> {
    await this.unload();
    this.ctx = await initLlama({
      model: model.uri,
      n_ctx: opts.nCtx,
      n_gpu_layers: opts.gpuLayers ?? 99,
      n_threads: opts.threads,
      use_mlock: true,
      /* The prompt builder keeps every request under n_ctx itself; so the context never shifts. */
      ctx_shift: false,
    });
    const { gpu, reasonNoGPU, devices, model: m } = this.ctx;
    this.devInfo = { gpu, reasonNoGPU, devices, desc: m.desc, sizeMB: Math.round(m.size / 1048576), nParams: m.nParams };
    if (__DEV__) console.log("[llama.rn] loaded", JSON.stringify(this.devInfo));
    this.session = { model, nCtx: opts.nCtx };
    return this.session;
  }

  async unload(): Promise<void> {
    /* stopCompletion() only flags the native loop; releasing the context while it still computes segfaults in ggml. */
    if (this.inflight) await this.inflight.catch(() => undefined);
    if (this.ctx) {
      await this.ctx.release();
      this.ctx = null;
    }
    this.session = null;
  }

  async *generate(session: Session, messages: Message[], opts: GenOpts, signal: AbortSignal): AsyncIterable<Delta> {
    const ctx = this.ctx;
    if (!ctx || session !== this.session) throw new Error("model not loaded");
    const queue: Delta[] = [];
    let wake: (() => void) | null = null;
    let finished = false;
    let failure: unknown = null;
    const push = (d: Delta) => {
      queue.push(d);
      wake?.();
    };
    const started = Date.now();
    let ttft = 0;
    /* llama.rn streams the parsed content/reasoning as accumulated strings, so emit only what is new; with a prefill (F443) they start with it. */
    const cont = opts.continueFrom;
    const baseText = cont ? prefillText(cont.text) : "";
    const baseReasoning = cont?.reasoning?.trim() ?? "";
    let sentText = 0;
    let sentReasoning = 0;
    const emit = (parsedContent: string | undefined, parsedReasoning: string | undefined) => {
      const content = parsedContent === undefined ? undefined : pastPrefill(parsedContent, baseText);
      const reasoning = parsedReasoning === undefined ? undefined : pastPrefill(parsedReasoning, baseReasoning);
      if (reasoning && reasoning.length > sentReasoning) {
        push({ reasoning: reasoning.slice(sentReasoning) });
        sentReasoning = reasoning.length;
      }
      if (content && content.length > sentText) {
        push({ text: content.slice(sentText) });
        sentText = content.length;
      }
    };
    const onAbort = () => void ctx.stopCompletion();
    signal.addEventListener("abort", onAbort, { once: true });
    const sampler = sampling(opts);
    const wire = messages.map((m) => ({ role: m.role, content: m.content }));
    const enableThinking = opts.reasoning ?? true;
    /* F443: this JSI has no continue_final_message, so the rendered history plus the prefill goes as a raw prompt; prefill_text lets the parser read the whole turn. */
    let input: Record<string, unknown> = { messages: wire };
    let stop = opts.stop ?? [];
    if (cont) {
      const formatted = await ctx.getFormattedChat(wire, undefined, { jinja: true, enable_thinking: enableThinking, reasoning_format: "auto", add_generation_prompt: true });
      if (formatted.type === "jinja") {
        const j = formatted as JinjaFormattedChatResult;
        const tags = j.thinking_start_tag && j.thinking_end_tag ? { start: j.thinking_start_tag, end: j.thinking_end_tag } : undefined;
        const turn = continuationPrompt(j.prompt, j.generation_prompt ?? "", cont, tags);
        input = {
          prompt: turn.prompt,
          generation_prompt: turn.generation,
          prefill_text: turn.prefill,
          ...(typeof j.chat_format === "number" ? { chat_format: j.chat_format } : {}),
          ...(j.chat_parser ? { chat_parser: j.chat_parser } : {}),
          ...(j.preserved_tokens ? { preserved_tokens: j.preserved_tokens } : {}),
        };
        stop = [...stop, ...(j.additional_stops ?? [])];
      } else input = { prompt: formatted.prompt + prefillText(cont.text) };
    }
    this.inflight = ctx
      .completion(
        {
          ...input,
          n_predict: opts.maxTokens ?? ANSWER_CEILING,
          n_threads: opts.threads,
          temperature: sampler.temperature,
          top_p: sampler.topP,
          penalty_repeat: sampler.repeatPenalty,
          penalty_last_n: sampler.repeatLastN,
          penalty_present: sampler.presencePenalty,
          penalty_freq: sampler.frequencyPenalty,
          dry_multiplier: sampler.dryMultiplier,
          dry_base: sampler.dryBase,
          dry_allowed_length: sampler.dryAllowedLength,
          dry_penalty_last_n: sampler.dryPenaltyLastN,
          dry_sequence_breakers: sampler.drySequenceBreakers,
          stop,
          enable_thinking: enableThinking,
          reasoning_format: "auto",
          ...(opts.schema ? { response_format: { type: "json_schema" as const, json_schema: { strict: true, schema: opts.schema } } } : {}),
        },
        (data) => {
          /* rewind() clears the stop flag when the native worker starts the completion, so a stop sent before that is lost; repeat it on the first token. */
          if (signal.aborted) void ctx.stopCompletion();
          if (!ttft) ttft = Date.now() - started;
          if (data.accumulated_text === undefined) push({ text: data.token });
          else emit(data.content, data.reasoning_content);
        },
      )
      .then((res) => {
        emit(res.content, res.reasoning_content);
        this.devInfo.timings = res.timings;
        if (__DEV__) console.log("[llama.rn] timings", JSON.stringify(res.timings));
        const tps = res.timings?.predicted_per_second ?? 0;
        this.last = { tokPerSec: tps, ttftMs: ttft, ctxUsed: (res.tokens_evaluated ?? 0) + (res.tokens_predicted ?? 0), memMB: 0 };
        push({ done: { promptTokens: res.tokens_evaluated ?? 0, completionTokens: res.tokens_predicted ?? 0, ttftMs: ttft, tokPerSec: tps } });
      })
      .catch((e: unknown) => {
        failure = e;
      })
      .finally(() => {
        finished = true;
        this.inflight = null;
        wake?.();
      });
    try {
      while (true) {
        const d = queue.shift();
        if (d) {
          yield d;
          if (d.done) return;
          continue;
        }
        if (failure) throw failure;
        if (finished) return;
        await new Promise<void>((r) => (wake = r));
        wake = null;
      }
    } finally {
      signal.removeEventListener("abort", onAbort);
    }
  }

  stats(): Stats {
    return this.last;
  }

  /** llama.cpp's own bench (S31): one sequence, one repetition; tracked as in-flight so an unload waits for it. */
  async bench(pp: number, tg: number): Promise<BenchTimings> {
    const ctx = this.ctx;
    if (!ctx) throw new Error("model not loaded");
    const run = ctx.bench(pp, tg, 1, 1);
    this.inflight = run;
    try {
      const r = await run;
      if (__DEV__) console.log("[llama.rn] bench", JSON.stringify(r));
      return { promptTokPerSec: r.speedPp, genTokPerSec: r.speedTg };
    } finally {
      this.inflight = null;
    }
  }
}
