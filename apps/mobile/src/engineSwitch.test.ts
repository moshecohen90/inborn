import { beforeEach, describe, expect, it, vi } from "vitest";
import { BESIDE_PAPER, type Delta, type GenOpts, type LoadOptions, type Message, type ModelRef, type Session } from "@inborn/core";

/* Round 134J: build 40, iPhone 13 Pro. The guard released the weights for memory and switched to Instant, but a turn
   that asked for its session meanwhile loaded Fast again. */

const FAST: ModelRef = { id: "fast", uri: "file://fast.gguf" };
const INSTANT: ModelRef = { id: "instant", uri: "file://instant.gguf" };

const lm = vi.hoisted(() => {
  const state = {
    loads: [] as string[],
    contexts: [] as number[],
    loaded: null as string | null,
    releaseGate: null as Promise<void> | null,
  };
  return state;
});

class FakeLM {
  readonly id = "llama.rn" as const;
  private session: Session | null = null;
  capabilities() {
    return { tools: false, maxContext: 4096, continuation: false };
  }
  async load(model: ModelRef, o: LoadOptions): Promise<Session> {
    lm.loads.push(model.id);
    lm.contexts.push(o.nCtx);
    lm.loaded = model.id;
    this.session = { model, nCtx: o.nCtx ?? 4096 };
    return this.session;
  }
  async unload(): Promise<void> {
    if (lm.releaseGate) await lm.releaseGate;
    lm.loaded = null;
  }
  stats() {
    return { tokPerSec: 10, ttftMs: 1, ctxUsed: 1, memMB: 0 };
  }
  async *generate(_s: Session, _messages: Message[], _o: GenOpts, _signal: AbortSignal): AsyncIterable<Delta> {
    yield { text: `answer from ${lm.loaded}` };
  }
}

const fake = vi.hoisted(() => ({ engine: null as unknown, model: null as unknown }));
vi.mock("./adapters", () => ({ createEngine: () => fake }));
vi.mock("./vault/store", () => ({ getVault: () => ({ markLoading() {}, model: (id: string) => (id === "reader" ? { paperTokens: 5120 } : undefined) }) }));

type EngineModule = typeof import("./engine");

const fresh = async (): Promise<EngineModule> => {
  vi.resetModules();
  Object.assign(lm, { loads: [], contexts: [], loaded: null, releaseGate: null });
  fake.engine = new FakeLM();
  fake.model = { ...FAST };
  const e = await import("./engine");
  e.registerModelResolver((tier) => (tier === "instant" ? INSTANT : tier === "fast" ? FAST : null));
  return e;
};

const gate = () => {
  let open: () => void = () => undefined;
  const promise = new Promise<void>((r) => (open = r));
  return { promise, open };
};

describe("a memory switch while a turn asks for its session (round 134J)", () => {
  beforeEach(() => {
    (globalThis as { __DEV__?: boolean }).__DEV__ = false;
  });

  it("a turn that loads while the guard releases the old weights gets the new model", async () => {
    const e = await fresh();
    await e.loadSession();
    const release = gate();
    lm.releaseGate = release.promise;
    /* The guard: unload for memory, then the switch that names Instant and leaves it for the next message. */
    /* The vault's "In use" re-reads the engine's model on every state change. */
    const seen: (string | null)[] = [];
    e.subscribeEngineState(() => seen.push(e.engineModelId()));
    void e.unloadSession("memory");
    const switched = e.switchModel("instant", false);
    /* The turn asks for its session while the release is still running. */
    const turn = e.loadSession();
    release.open();
    const s = await turn;
    await switched;
    expect(s.model.id).toBe("instant");
    expect(lm.loads).toEqual(["fast", "instant"]);
    expect(e.getEngine().model.id).toBe("instant");
    expect(e.getLoadedModelId()).toBe("instant");
    expect(seen.at(-1)).toBe("instant");
    expect(seen).toContain("instant");
  });

  it("the vault hears about the switched model even when nothing loads it yet", async () => {
    const e = await fresh();
    await e.loadSession();
    const seen: (string | null)[] = [];
    e.subscribeEngineState(() => seen.push(e.engineModelId()));
    await e.switchModel("instant", false);
    expect(seen.at(-1)).toBe("instant");
  });
});

describe("how much a model can hold", () => {
  it("is a whole paper and what is said about it, for a model that answers best from all of it", async () => {
    const e = await fresh();
    await e.loadSession();
    fake.model = { id: "reader", uri: "file://reader.litertlm" };
    await e.unloadSession("switch");
    await e.loadSession();
    expect(lm.contexts).toEqual([4096, 5120 + BESIDE_PAPER]);
  });
});
