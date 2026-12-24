import { ANSWER_CEILING, InferenceQueue, isQueuedAbort, type BenchTimings, type Delta, type GenOpts, type LocalLM, type Message, type ModelRef, type Session, type Tier } from "@inborn/core";
import { createEngine, type Engine } from "./adapters";
import { getVault } from "./vault/store";

export type EngineState = "unloaded" | "loading" | "loaded";
export type UnloadReason = "idle" | "critical" | "memory" | "switch" | "manual";

/** What the device guard (spec §6.5) is allowed to change between answers. */
export interface GenerationCaps {
  maxTokens: number;
  threads: number | null;
  gpuLayers: number | null;
  nCtx: number;
}

/** Weights leave memory after this long without an answer (spec §5.7); the next message loads them again. */
/* Dev bundles may shorten the idle unload (EXPO_PUBLIC_IDLE_UNLOAD_MS=20000) to drive the unload and reload paths on an emulator in seconds. */
const DEV_IDLE_MS = __DEV__ ? Number(process.env.EXPO_PUBLIC_IDLE_UNLOAD_MS ?? NaN) : NaN;
export const IDLE_UNLOAD_MS = Number.isFinite(DEV_IDLE_MS) && DEV_IDLE_MS > 0 ? DEV_IDLE_MS : 10 * 60_000;

let raw: Engine | null = null;
let guarded: Engine | null = null;
let session: Promise<Session> | null = null;
let live: Session | null = null;
let state: EngineState = "unloaded";
let unloadReason: UnloadReason | null = null;
let generating = 0;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let caps: GenerationCaps = { maxTokens: ANSWER_CEILING, threads: null, gpuLayers: null, nCtx: 4096 };
let lastGuardStop = false;
let unloading: Promise<void> | null = null;
let pauseCheck: (() => boolean) | null = null;
let pausedByGuard = false;
let resolveModel: ((tier: Tier) => ModelRef | null) | null = null;
/* A guard switch (§6.5) lasts for this run only: the vault's default is untouched and comes back at the next launch. */
let sessionOverride = false;
let lastLoadMs = 0;
const running = new Set<AbortController>();
/* §10.3 case 23: chat, the documents ask, quick actions and the benchmark share one llama.cpp context, so they take turns on it. */
const inference = new InferenceQueue();
/* Answers someone waits for, the queued ones included, and when the last one ended. */
let asked = 0;
let askedAt = -Infinity;
/* Replies with `background` that are running right now. */
let writing = 0;
let makeWay: (() => Promise<void>) | null = null;
const stateListeners = new Set<(s: EngineState) => void>();
const activityListeners = new Set<(busy: boolean) => void>();

const setState = (s: EngineState) => {
  if (s === state) return;
  state = s;
  for (const l of stateListeners) l(s);
};

const armIdle = () => {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    idleTimer = null;
    if (!generating && live) void unloadSession("idle");
  }, IDLE_UNLOAD_MS);
};

function getRaw(): Engine {
  return (raw ??= createEngine());
}

export function getEngine(): Engine {
  return (guarded ??= guard());
}

/** The engine if a screen already created it; the guard must not create it before prepareEngine() settled (web probes its host). */
export const peekEngine = (): Engine | null => raw;

/** One load per app run: screens mount and unmount, the weights stay resident until idle unload or the guard drops them. */
export function loadSession(nCtx = caps.nCtx): Promise<Session> {
  if (!session) {
    const engine = getRaw();
    const vault = getVault();
    setState("loading");
    /* Never start a load while the previous weights are still being released. */
    const started = Date.now();
    let model = engine.model;
    session = (unloading ?? Promise.resolve())
      .then(() => {
        /* Read after the release: a guard switch that unloaded the old weights has named the next model by then. */
        model = engine.model;
        /* A crash inside load() leaves the "loading" mark on disk, which quarantines the file at next boot (§10.1 #8). */
        vault.markLoading(model.id, true);
        return engine.engine.load(model, { nCtx, threads: caps.threads ?? undefined, gpuLayers: caps.gpuLayers ?? undefined });
      })
      .then((s) => {
        lastLoadMs = Date.now() - started;
        vault.markLoading(model.id, false);
        live = s;
        unloadReason = null;
        setState("loaded");
        armIdle();
        return s;
      })
      .catch((e: unknown) => {
        /* A rejection means the process survived: only a crash (no catch runs) may leave the mark and quarantine the file. */
        vault.markLoading(model.id, false, false);
        session = null;
        setState("unloaded");
        throw e;
      });
  }
  return session;
}

const waitIdle = async (): Promise<void> => {
  for (let i = 0; generating && i < 100; i++) await new Promise((r) => setTimeout(r, 50));
};

/** Drops the weights; a running answer is stopped first. The next generate() (or noteForeground after idle) loads again. */
export function unloadSession(reason: UnloadReason = "manual"): Promise<void> {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = null;
  if (!session) return unloading ?? Promise.resolve();
  const pending = session;
  session = null;
  live = null;
  unloadReason = reason;
  setState("unloaded");
  if (generating) stopGeneration();
  const done = (async () => {
    await waitIdle();
    try {
      await pending;
    } catch {
      return;
    }
    await getRaw().engine.unload();
    if (__DEV__) console.log(`[inborn] engine unloaded (${reason})`);
  })().finally(() => {
    if (unloading === done) unloading = null;
  });
  unloading = done;
  return done;
}

/** Aborts every running answer; the guard uses it for critical heat, memory pressure and the background grace. */
export function stopGeneration(): void {
  lastGuardStop = running.size > 0;
  for (const ac of running) ac.abort();
}

/** True when the last answer was cut by the guard rather than the user (Chat.tsx only sees its own signal). */
export const wasStoppedByGuard = (): boolean => lastGuardStop;

/** Asked on every streamed token: Android pauses JS timers in the background, so the 15 s grace (§6.5) is enforced here. */
export function setPauseCheck(fn: (() => boolean) | null): void {
  pauseCheck = fn;
}

/** Whether an answer was paused by the check since the last call; reading clears it. */
export function consumePausedByGuard(): boolean {
  const was = pausedByGuard;
  pausedByGuard = false;
  return was;
}

export function setGenerationCaps(next: Partial<GenerationCaps>): void {
  caps = { ...caps, ...next };
}

export const getGenerationCaps = (): GenerationCaps => caps;
/** True while the guard has swapped the engine's model away from the vault's default for this run. */
export const hasSessionOverride = (): boolean => sessionOverride;
/** Wall-clock ms of the most recent load. */
export const getLastLoadMs = (): number => lastLoadMs;
export const getEngineState = (): EngineState => state;
export const getUnloadReason = (): UnloadReason | null => unloadReason;
export const isGenerating = (): boolean => generating > 0;
/** Only background work is running (GenOpts.background). */
export const isWriting = (): boolean => writing > 0 && writing === generating;
/** Someone waits for an answer, or got one less than `quietMs` ago. */
export const wasAskedWithin = (quietMs: number): boolean => asked > 0 || Date.now() - askedAt < quietMs;

/** Called when someone asks for an answer; the answer starts once the promise it returns has settled. */
export function setMakeWay(fn: (() => Promise<void>) | null): void {
  makeWay = fn;
}

/** Holds background work off until the returned function is called. */
function ask(): { clear: Promise<void>; done(): void } {
  asked++;
  const clear = makeWay?.().catch((e: unknown) => console.warn("[inborn] background work did not stop", e)) ?? Promise.resolve();
  return {
    clear,
    done: () => {
      asked--;
      askedAt = Date.now();
    },
  };
}

export function subscribeEngineState(l: (s: EngineState) => void): () => void {
  stateListeners.add(l);
  return () => void stateListeners.delete(l);
}

export function subscribeActivity(l: (busy: boolean) => void): () => void {
  activityListeners.add(l);
  return () => void activityListeners.delete(l);
}

/** Idle-unloaded weights come back as soon as the app is in front again, so the first message does not pay the load. */
export function noteForeground(): void {
  if (state === "unloaded" && unloadReason === "idle") void loadSession().catch((e: unknown) => console.warn("[inborn] reload after idle failed", e));
  else if (live) armIdle();
}

export function noteBackground(): void {
  if (live) armIdle();
}

/** The catalog (M2) plugs in here; until then there is one model and switching reports false. */
export function registerModelResolver(r: (tier: Tier) => ModelRef | null): void {
  resolveModel = r;
}

/** Switches between answers, never mid-answer (spec §6.5). Resolves false when no model of that tier is available; `load` false leaves the new model for the next message. */
export function switchModel(tier: Tier, load = true): Promise<boolean> {
  const done = runSwitch(tier, load);
  const settled = done.then(
    () => undefined,
    () => undefined,
  );
  switching = settled;
  void settled.then(() => {
    if (switching === settled) switching = null;
  });
  return done;
}

async function runSwitch(tier: Tier, load: boolean): Promise<boolean> {
  const engine = getRaw();
  const ref = resolveModel?.(tier) ?? null;
  if (!ref) return false;
  if (ref.id === engine.model.id) return true;
  await waitIdle();
  /* Same tick as the unload: a turn that loads while the old weights are released must get the new model, not the old one without its projector (round 134J). */
  const released = unloadSession("switch");
  engine.model = ref;
  sessionOverride = true;
  for (const l of stateListeners) l(state);
  await released;
  if (load) await loadSession();
  return true;
}

let switching: Promise<void> | null = null;

/** The model the next answer runs on, once a switch the guard started has named it. */
export async function settledModelId(): Promise<string> {
  while (switching) await switching;
  return getRaw().model.id;
}

/** The model the engine runs, a guard switch included; null before a screen created the engine. */
export const engineModelId = (): string | null => raw?.model.id ?? null;

/** The model whose weights answer right now; null while nothing is loaded. */
export const getLoadedModelId = (): string | null => live?.model.id ?? null;

let carriedOver = false;

/** The chat sends a turn again because a guard switch moved it to another model; its answer belongs to the switch. */
export const noteCarriedOver = (): void => void (carriedOver = true);

/** Whether the answer that just finished was such a turn; reading clears it. */
export function consumeCarriedOver(): boolean {
  const was = carriedOver;
  carriedOver = false;
  return was;
}

export interface BenchmarkRun {
  timings: BenchTimings;
  /** Cold load before the run; 0 when the weights were already resident. */
  loadMs: number;
  memMB: number | null;
}

/**
 * S31 "Benchmark on this phone": times `pp` prompt tokens and `tg` generated tokens on `ref`. Another model in use is unloaded
 * for the run and comes back lazily on the next message; null when the engine cannot bench (web, null engine).
 */
export async function benchmarkModel(ref: ModelRef, pp: number, tg: number): Promise<BenchmarkRun | null> {
  const engine = getRaw();
  const lm = engine.engine;
  if (!lm.bench) return null;
  /* The bench runs on the same context as an answer (§10.3 case 23), so it waits for its turn like one. */
  const wait = ask();
  const release = await inference.acquire();
  try {
    await wait.clear;
    return await runBenchmark(engine, lm, ref, pp, tg);
  } finally {
    release();
    wait.done();
  }
}

async function runBenchmark(engine: Engine, lm: LocalLM, ref: ModelRef, pp: number, tg: number): Promise<BenchmarkRun | null> {
  if (!lm.bench) return null;
  const previous = engine.model;
  const swap = ref.uri !== previous.uri;
  if (swap) {
    await unloadSession("switch");
    engine.model = ref;
  }
  if (++generating === 1) for (const l of activityListeners) l(true);
  try {
    const resident = live !== null;
    await loadSession();
    const loadMs = resident ? 0 : lastLoadMs;
    const timings = await lm.bench(pp, tg);
    const memMB = (lm as { devInfo?: { sizeMB?: unknown } }).devInfo?.sizeMB;
    return { timings, loadMs, memMB: typeof memMB === "number" ? memMB : null };
  } finally {
    if (--generating === 0) for (const l of activityListeners) l(false);
    if (swap) {
      await unloadSession("switch");
      engine.model = previous;
    } else if (live) armIdle();
  }
}

/* Every answer goes through here: caps applied, the guard can abort it, a stale session after an unload is replaced by the live one. */
function guard(): Engine {
  const lm = () => getRaw().engine;
  async function* answer(messages: Message[], opts: GenOpts, signal: AbortSignal, clear?: Promise<void>): AsyncIterable<Delta> {
    /* Waits for whatever is already answering; a send cancelled while it waits yields nothing and never touches the context. */
    let turn: (() => void) | undefined;
    try {
      turn = await inference.acquire(signal);
    } catch (e: unknown) {
      if (isQueuedAbort(e)) return;
      throw e;
    }
    const release = turn;
    let s: Session;
    try {
      await clear;
      s = await loadSession();
      messages = await withProjector(s, messages);
    } catch (e: unknown) {
      release();
      throw e;
    }
    const ac = new AbortController();
    const onAbort = () => ac.abort();
    if (signal.aborted) ac.abort();
    else signal.addEventListener("abort", onAbort, { once: true });
    running.add(ac);
    lastGuardStop = false;
    if (idleTimer) clearTimeout(idleTimer);
    if (opts.background) writing++;
    if (++generating === 1) for (const l of activityListeners) l(true);
    try {
      const merged: GenOpts = { ...opts, maxTokens: Math.min(opts.maxTokens ?? caps.maxTokens, caps.maxTokens), threads: opts.threads ?? caps.threads ?? undefined };
      for await (const d of lm().generate(s, messages, merged, ac.signal)) {
        if (!opts.background && !ac.signal.aborted && pauseCheck?.()) {
          pausedByGuard = true;
          lastGuardStop = true;
          ac.abort();
          if (__DEV__) console.log("[inborn] answer paused: background grace expired");
        }
        yield d;
      }
    } finally {
      running.delete(ac);
      signal.removeEventListener("abort", onAbort);
      if (opts.background) writing--;
      if (--generating === 0) {
        for (const l of activityListeners) l(false);
        if (live) armIdle();
      }
      release();
    }
  }
  const engine: LocalLM = {
    get id() {
      return lm().id;
    },
    capabilities: () => lm().capabilities(),
    load: (m, o) => lm().load(m, o),
    unload: () => unloadSession("manual"),
    embed: (t) => lm().embed(t),
    stats: () => lm().stats(),
    async *generate(_stale: Session, messages: Message[], opts: GenOpts, signal: AbortSignal): AsyncIterable<Delta> {
      if (opts.background) return yield* answer(messages, opts, signal);
      const wait = ask();
      try {
        yield* answer(messages, opts, signal, wait.clear);
      } finally {
        wait.done();
      }
    },
  };
  Object.defineProperty(engine, "devInfo", { get: () => (lm() as { devInfo?: unknown }).devInfo, enumerable: true });
  return {
    engine,
    get model() {
      return getRaw().model;
    },
  };
}

type Seeing = LocalLM & { enableVision?: (path: string) => Promise<boolean> };

/** Attaches the vision projector (spec §6.2) to the resident model; false when the engine or model cannot see. */
export async function enableVision(mmprojPath: string): Promise<boolean> {
  /* On the context's turn: a memory warning during the 668 MB load must not release the weights under it. */
  const wait = ask();
  const turn = await inference.acquire();
  try {
    await wait.clear;
    return await attach(await loadSession(), mmprojPath);
  } finally {
    turn();
    wait.done();
  }
}

async function attach(s: Session, mmprojPath: string): Promise<boolean> {
  const lm = getRaw().engine as Seeing;
  const on = lm.enableVision ? await lm.enableVision(mmprojPath) : false;
  /* The guard unloaded these weights while the projector loaded: it is attached to nothing. */
  if (live !== s) return false;
  if (on) setVisionEased(false);
  return on;
}

let resolveProjector: ((modelId: string) => string | null) | null = null;

/** Where the projector of a model is on disk, so a turn whose model changed under it attaches that model's own pack. */
export function registerVisionResolver(r: (modelId: string) => string | null): void {
  resolveProjector = r;
}

/**
 * A picture never goes out blind (round 134J): an engine without its projector drops the image and the model answers
 * from the text around it. A new picture gets the projector of the model that answers; older pictures stay out while
 * the guard has eased memory, as round 134E decided.
 */
async function withProjector(s: Session, messages: Message[]): Promise<Message[]> {
  if (!messages.some((m) => m.images?.length) || getRaw().engine.capabilities().vision) return messages;
  const last = [...messages].reverse().find((m) => m.role === "user");
  if (!last?.images?.length && visionEased) return messages.map(({ images: _drop, ...rest }) => rest);
  const path = resolveProjector?.(s.model.id) ?? null;
  if (path && (await attach(s, path))) return messages;
  throw new Error("vision-unavailable");
}

let visionEased = false;
const visionListeners = new Set<() => void>();
const setVisionEased = (v: boolean) => {
  if (v === visionEased) return;
  visionEased = v;
  for (const l of visionListeners) l();
};

/** True while the guard has dropped the projector to free memory; text turns then leave older pictures out instead of loading it again. */
export const isVisionEased = (): boolean => visionEased;
export const clearVisionEased = (): void => setVisionEased(false);
export function subscribeVisionEased(l: () => void): () => void {
  visionListeners.add(l);
  return () => void visionListeners.delete(l);
}

/** Frees the projector and its compute buffers and keeps the model; false when none was attached. */
export async function releaseVision(): Promise<boolean> {
  const lm = raw?.engine as (LocalLM & { releaseVision?: () => Promise<boolean> }) | undefined;
  if (!lm?.releaseVision || !lm.capabilities().vision) return false;
  /* llama.rn runs a completion and the release on separate native workers: freeing the projector under a queued picture prompt segfaults in mtmd_tokenize. */
  const turn = await inference.acquire();
  try {
    const freed = await lm.releaseVision();
    if (freed) setVisionEased(true);
    return freed;
  } finally {
    turn();
  }
}

/** Frees the weights for a speech model, on the context's turn: an answer that runs or waits comes first. Rejects when `signal` aborts the wait. */
export async function makeRoom(signal: AbortSignal): Promise<void> {
  const turn = await inference.acquire(signal);
  try {
    await unloadSession("manual");
  } finally {
    turn();
  }
}

/** After the vault switches the default model: drop the weights and the engine so the next loadSession() picks the new file. */
export async function resetEngine(): Promise<void> {
  await unloadSession("switch").catch((e: unknown) => console.warn("[inborn] unload", e));
  raw = null;
  sessionOverride = false;
  setVisionEased(false);
}
