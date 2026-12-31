import { ANSWER_CEILING, afterReply, cutAt, estimateTokens, gemmaPrompt, sampling } from "@inborn/core";
import type { Capabilities, Delta, GenOpts, LoadOptions, LocalLM, Message, ModelRef, Session, Stats } from "@inborn/core";
import { liteRtLm, type LiteRtOpen, type LiteRtReply, type LiteRtWrite, type NativeLiteRtLm } from "../../modules/litert-lm";
import { stopUntilEnded } from "../lib/stopUntilEnded";
import { LiteRtStart, fileName } from "./liteRtStart";

/** What a graphics chip that has no memory for more is tried with. */
const LEAST_CONTEXT = 4096;
/** Gemma's own setting. */
const TOP_K = 64;
/** A reading cannot be stopped without losing all that was read, so it goes in pieces of about this long, or of one step. */
const PIECE_MS = 1500;
/** The engine reads in steps of 128 tokens or of eight times that, and a half empty one takes as long as a full one. */
const STEP = 128;
const BIG_STEP = 8;
const MOST_STEPS = 2 * BIG_STEP;
/** The token count of a piece is a guess until it is read; this much of a step is aimed at. */
const FILL = 0.92;
/** The engine leaves one text for another by saving the first one whole. With less memory free than this it is given up instead, and read again when it is needed. */
const SAVE_MB = 800;
/** A start pushes other apps out of memory; after this long the phone has got back what it will. */
const SETTLE_MS = 2000;

/** Questions about a paper get the same answer twice. */
const SEED = 0;

type Settings = Pick<LiteRtOpen, "temperature" | "topP" | "topK">;
type Written = Pick<LiteRtReply, "promptTokens" | "tokens" | "tokPerSec">;

/** A text in the engine's memory, and the settings it was opened with, which cannot be changed afterwards. */
interface Held {
  text: string;
  tokens: number;
  settings: string;
  /** How far the last piece was off the guess of its tokens: Chinese comes to more, English to fewer. */
  off?: number;
}

const goesOn = (held: Held | null, prompt: string, settings: Settings): boolean => !!held && prompt.startsWith(held.text) && held.settings === JSON.stringify(settings);

/** Left to itself the engine lets the model write line breaks and indents, a third of the notes' tokens. */
const onOneLine = (schema: Record<string, unknown>): string => JSON.stringify({ ...schema, "x-guidance": { whitespace_flexible: false, item_separator: ", ", key_separator: ": " } });

/** The next start on the chip asks for less context, and the one after that runs on the processor. */
const takeLess = ({ nCtx }: Session, start: LiteRtStart): void => (nCtx > LEAST_CONTEXT ? start.tooMuch(LEAST_CONTEXT) : start.failed());

const wasStopped = (e: unknown): boolean => (e as { code?: string } | null)?.code === "ERR_LITERT_STOPPED";

/**
 * Google's LiteRT-LM (Android, `.litertlm`). A paper is read once and kept; each question goes on from a copy of it.
 * Replies that need penalties or a form take the engine's other way in, which keeps the last talk instead.
 */
export class LiteRtLM implements LocalLM {
  readonly id = "litert-lm" as const;
  private session: Session | null = null;
  private last: Stats = { tokPerSec: 0, ttftMs: 0, ctxUsed: 0, memMB: 0 };
  private inflight: Promise<unknown> | null = null;
  private start: LiteRtStart | null = null;
  private threads: number | undefined;
  private asked = LEAST_CONTEXT;
  private paper: Held | null = null;
  /** The engine's memory still holds a question behind the paper. */
  private used = false;
  private talk: Held | null = null;
  private onText: ((id: string, text: string) => void) | null = null;
  private msPerStep = PIECE_MS;
  devInfo: Record<string, unknown> = {};

  constructor(private readonly native: NativeLiteRtLm = liteRtLm!) {
    native.addListener("onText", (e) => this.onText?.(e.id, e.text));
  }

  capabilities(): Capabilities {
    return { tools: false, maxContext: this.session?.nCtx ?? LEAST_CONTEXT, continuation: true, readsAhead: true, holdsWeights: true };
  }

  /** A crash of the graphics chip is answered by the processor at the next start; the file is not to blame. */
  blamesFile(model: ModelRef): boolean {
    return !new LiteRtStart(this.native, fileName(model.uri)).gpu;
  }

  async load(model: ModelRef, opts: LoadOptions): Promise<Session> {
    await this.unload();
    this.start = new LiteRtStart(this.native, fileName(model.uri));
    this.threads = opts.threads;
    this.asked = opts.nCtx;
    const session = { model, nCtx: opts.nCtx };
    await this.begin(session);
    return (this.session = session);
  }

  async unload(): Promise<void> {
    if (this.inflight) await this.inflight.catch(() => undefined);
    this.session = this.paper = this.talk = null;
    await this.native.unload();
  }

  async *generate(session: Session, messages: Message[], opts: GenOpts, signal: AbortSignal): AsyncIterable<Delta> {
    if (session !== this.session) throw new Error("model not loaded");
    const queue: Delta[] = [];
    let wake: (() => void) | null = null;
    let finished = false;
    let failure: unknown = null;
    const push = (d: Delta) => {
      queue.push(d);
      wake?.();
    };
    const work = Promise.resolve(this.inflight)
      .then(() => this.reply(session, messages, opts, signal, push))
      .catch((e: unknown) => {
        failure = e;
      })
      .then(() => {
        finished = true;
        wake?.();
        return this.rinse();
      })
      .finally(() => {
        if (this.inflight === work) this.inflight = null;
        void this.weigh(session, this.start!);
      });
    this.inflight = work;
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
  }

  stats(): Stats {
    return this.last;
  }

  private async begin(session: Session): Promise<void> {
    const start = this.start!;
    const { uri } = session.model;
    for (;;) {
      const gpu = start.gpu;
      session.nCtx = start.fits(this.asked);
      const cache = `${fileName(uri)}-${this.native.version}-${gpu ? "gpu" : "cpu"}`;
      await this.native.clearCache(cache);
      start.enter();
      try {
        const startMs = await this.native.load(decodeURI(uri.replace(/^file:\/\//, "")), { gpu, nCtx: session.nCtx, threads: this.threads, cache });
        start.rest();
        this.devInfo = { gpu, startMs };
        if (!gpu || !(await this.short())) return;
        await this.native.unload();
      } catch (e) {
        if (!gpu) throw e;
      }
      takeLess(session, start);
    }
  }

  /** What the graphics chip holds the phone cannot take back, so a phone left short by it would close this app or have the guard unload it, time after time. */
  private async short(): Promise<boolean> {
    if (!(await this.native.memory()).low) return false;
    await new Promise((r) => setTimeout(r, SETTLE_MS));
    return (await this.native.memory()).low;
  }

  /** Not part of the answer: the guard may want the engine gone before this has made up its mind. */
  private async weigh(session: Session, start: LiteRtStart): Promise<void> {
    if (start.gpu && (await this.short().catch(() => false))) takeLess(session, start);
  }

  private async reply(session: Session, messages: Message[], opts: GenOpts, signal: AbortSignal, push: (d: Delta) => void): Promise<void> {
    if (signal.aborted) return;
    const start = this.start!;
    const asked = Date.now();
    let firstAt = 0;
    const say = (text: string) => {
      firstAt ||= Date.now();
      push({ text });
    };
    start.enter();
    try {
      const written = await this.answer(messages, opts, signal, say).catch(async (e: unknown) => {
        /* The chip can start and still fail at its first words. */
        if (wasStopped(e) || firstAt || !start.gpu || start.proven) throw e;
        start.failed();
        await this.native.unload();
        this.paper = this.talk = null;
        await this.begin(session);
        return this.answer(messages, opts, signal, say);
      });
      if (!written) return;
      const { promptTokens, tokens, tokPerSec } = written;
      const ttftMs = firstAt ? firstAt - asked : 0;
      this.last = { tokPerSec, ttftMs, ctxUsed: promptTokens + tokens, memMB: 0 };
      push({ done: { promptTokens, completionTokens: tokens, ttftMs, tokPerSec } });
    } catch (e) {
      if (!wasStopped(e)) throw e;
    } finally {
      start.rest(firstAt > 0);
    }
  }

  private answer(messages: Message[], opts: GenOpts, signal: AbortSignal, say: (text: string) => void): Promise<Written | null> {
    const s = sampling(opts);
    const settings = { temperature: s.temperature, topP: s.topP, topK: TOP_K };
    if (opts.maxTokens === 0) return this.readAhead(gemmaPrompt(messages, { open: true }), settings, signal);
    const prompt = gemmaPrompt(messages, { from: opts.continueFrom });
    const maxTokens = opts.maxTokens ?? ANSWER_CEILING;
    const penalties = { repeatPenalty: s.repeatPenalty, repeatLastN: s.repeatLastN, presencePenalty: s.presencePenalty, frequencyPenalty: s.frequencyPenalty };
    const plain = !opts.schema && s.repeatPenalty === 1 && !s.presencePenalty && !s.frequencyPenalty;
    if (plain) return this.answerFromPaper(prompt, settings, maxTokens, signal, say);
    return this.answerInTalk(prompt, settings, { maxTokens, ...penalties, ...(opts.schema ? { schema: onOneLine(opts.schema) } : {}) }, signal, say);
  }

  private async readAhead(prompt: string, settings: Settings, signal: AbortSignal): Promise<null> {
    await this.leaveFor("paper");
    if (!goesOn(this.paper, prompt, settings)) {
      await this.forget("paper");
      await this.native.open("paper", { ...settings, talk: false, json: false, seed: SEED });
      this.paper = { text: "", tokens: 0, settings: JSON.stringify(settings) };
    }
    await this.readOn("paper", this.paper!, prompt, signal);
    return null;
  }

  private async answerFromPaper(prompt: string, settings: Settings, maxTokens: number, signal: AbortSignal, say: (text: string) => void): Promise<Written | null> {
    const kept = goesOn(this.paper, prompt, settings) ? this.paper : null;
    const mine: Held = kept ? { ...kept } : { text: "", tokens: 0, settings: "" };
    this.used ||= !!kept;
    await this.leaveFor(kept ? "paper" : "answer");
    if (kept) await this.native.copy("paper", "answer");
    else await this.native.open("answer", { ...settings, talk: false, json: false, seed: SEED });
    try {
      await this.readOn("answer", mine, prompt, signal);
      if (signal.aborted) return null;
      const reply = await this.write("answer", "", { maxTokens }, signal, say);
      return { ...reply, promptTokens: mine.tokens };
    } finally {
      await this.native.close("answer");
    }
  }

  /**
   * A question that begins with the same words as the one before it makes the engine copy the whole paper first, seconds on a phone.
   * A line break read in between keeps the two apart; it runs once the answer is out, so nobody waits for it.
   */
  private async rinse(): Promise<void> {
    if (!this.used) return;
    this.used = false;
    /* The processor makes no such copy. */
    if (!this.paper || !this.start!.gpu) return;
    this.start!.enter();
    try {
      await this.native.copy("paper", "rinse");
      await this.native.read("rinse", "\n");
      await this.native.close("rinse");
    } catch {
      /* The next question is slower, no more than that. */
    } finally {
      this.start!.rest();
    }
  }

  private async answerInTalk(prompt: string, settings: Settings, how: LiteRtWrite, signal: AbortSignal, say: (text: string) => void): Promise<Written> {
    const form = how.schema !== undefined;
    const id = form ? "form" : "talk";
    const kept = !form && goesOn(this.talk, prompt, settings) ? this.talk : null;
    this.talk = form ? this.talk : null;
    await this.leaveFor(id);
    /* A new talk gets a new seed, so that asking again can bring another answer. */
    if (!kept) await this.native.open(id, { ...settings, talk: true, json: form, seed: form ? SEED : Math.floor(Math.random() * 2 ** 31) });
    let text = "";
    const reply = await this.write(id, prompt.slice(kept?.text.length ?? 0), how, signal, (t) => {
      text += t;
      say(t);
    });
    const promptTokens = (kept?.tokens ?? 0) + reply.promptTokens;
    if (form) await this.native.close(id);
    else if (reply.reason === "stop") this.talk = { text: afterReply(prompt, text), tokens: promptTokens + reply.tokens, settings: JSON.stringify(settings) };
    return { ...reply, promptTokens };
  }

  /** Reads what `prompt` says beyond what is held; a stop comes between two pieces, and what was read by then stays. */
  private async readOn(id: string, held: Held, prompt: string, signal: AbortSignal): Promise<void> {
    while (held.text.length < prompt.length && !signal.aborted) {
      const rest = prompt.slice(held.text.length);
      const piece = rest.slice(0, cutAt(rest, this.pieceOf(rest, held.off)));
      const from = Date.now();
      try {
        const tokens = await this.native.read(id, piece);
        held.tokens += tokens;
        held.off = tokens / estimateTokens(piece);
        this.msPerStep = Math.max(1, Date.now() - from) / Math.max(1, Math.ceil(tokens / STEP));
      } catch (e) {
        if (held === this.paper) this.paper = null;
        throw e;
      }
      held.text += piece;
    }
  }

  /** How many characters of `rest` fill as many steps as may go by before a stop is heard. */
  private pieceOf(rest: string, off = 1): number {
    const fit = Math.max(1, Math.min(MOST_STEPS, Math.floor(PIECE_MS / this.msPerStep)));
    /* From half a big step on the engine takes a whole one. */
    const steps = fit < BIG_STEP ? Math.min(fit, BIG_STEP / 2 - 1) : fit - (fit % BIG_STEP);
    const next = rest.slice(0, steps * STEP * 4);
    return Math.max(1, Math.floor((steps * STEP * FILL * next.length) / (estimateTokens(next) * off)));
  }

  private async write(id: string, text: string, how: LiteRtWrite, signal: AbortSignal, say: (text: string) => void): Promise<LiteRtReply> {
    this.onText = (from, t) => {
      if (from === id) say(t);
    };
    const ended = stopUntilEnded(signal, () => this.native.stop());
    try {
      return await this.native.write(id, text, how);
    } finally {
      ended();
      this.onText = null;
    }
  }

  private async leaveFor(next: "paper" | "answer" | "talk" | "form"): Promise<void> {
    const others = (["paper", "talk"] as const).filter((id) => id !== next && this[id]);
    if (!others.length || (await this.native.memory()).freeMB >= SAVE_MB) return;
    for (const id of others) await this.forget(id);
  }

  private async forget(id: "paper" | "talk"): Promise<void> {
    if (!this[id]) return;
    this[id] = null;
    await this.native.close(id);
  }
}
