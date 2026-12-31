import type { Capabilities, Delta, GenOpts, LoadOptions, LocalLM, Message, ModelRef, Session, Stats } from "@inborn/core";
import { liteRtLm } from "../../modules/litert-lm";
import { LiteRtLM } from "./liteRtLm";
import { LlamaRnLM } from "./llamaRn";

/** Models whose file is made for Google's engine; every other one is a GGUF. */
export const forLiteRt = (uri: string): boolean => uri.endsWith(".litertlm");

/** The phone's two engines behind one: the model's file says which of them runs it. Only one holds a model at a time. */
export class PhoneLM implements LocalLM {
  private readonly gguf = new LlamaRnLM();
  private litert: LiteRtLM | null = null;
  private running: LocalLM | null = null;

  /** `model`: the one the next answer comes from; a switch changes it before anything is loaded. */
  constructor(private readonly model: () => ModelRef) {}

  get id() {
    return this.engine().id;
  }

  get devInfo(): Record<string, unknown> {
    return (this.running as { devInfo?: Record<string, unknown> } | null)?.devInfo ?? {};
  }

  capabilities(): Capabilities {
    return this.engine().capabilities();
  }

  blamesFile(model: ModelRef): boolean {
    return this.engine(model).blamesFile?.(model) ?? true;
  }

  async load(model: ModelRef, opts: LoadOptions): Promise<Session> {
    const next = this.engine(model);
    if (this.running !== next) await this.unload();
    this.running = next;
    return next.load(model, opts);
  }

  async unload(): Promise<void> {
    await this.running?.unload();
    this.running = null;
  }

  generate(session: Session, messages: Message[], opts: GenOpts, signal: AbortSignal): AsyncIterable<Delta> {
    return this.engine(session.model).generate(session, messages, opts, signal);
  }

  stats(): Stats {
    return this.engine().stats();
  }

  private engine(model: ModelRef = this.model()): LocalLM {
    return liteRtLm && forLiteRt(model.uri) ? (this.litert ??= new LiteRtLM(liteRtLm)) : this.gguf;
  }
}
