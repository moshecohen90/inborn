import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RawSignals } from "./signals";

/* Round 134E: build 38, iPhone 13 Pro. A memory warning switched Fast to Instant, and the guard then stopped every answer
   Instant began for the next ~50 s ("The" · stopped, then a turn with 0 tokens and no row). */

const engine = vi.hoisted(() => {
  const e = {
    model: "fast",
    state: "loaded" as "unloaded" | "loading" | "loaded",
    generating: false,
    tokPerSec: 12,
    guardStop: false,
    stops: 0,
    unloads: [] as string[],
    switches: [] as string[],
    /** The model whose weights are resident, when it is not the one the engine names. */
    weights: null as string | null,
    holdsWeights: false,
    activity: new Set<(busy: boolean) => void>(),
  };
  return e;
});

const signals = vi.hoisted(() => ({ onPatch: null as ((p: Partial<RawSignals>) => void) | null }));
const GB = 1024 ** 3;
/* What an Android phone says about its memory; null = another device. */
const phone = vi.hoisted(() => ({ memory: null as { availMem: number; threshold: number; lowMemory: boolean } | null, modelBytes: 1 }));

vi.mock("react-native", () => ({ AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock("../../modules/device-guard", () => ({ isAndroidSnapshot: () => !!phone.memory }));
vi.mock("../../modules/background-task", () => ({ backgroundTask: { begin: () => -1, end() {} }, onBackgroundTaskExpire: () => () => undefined }));
vi.mock("../vault/store", () => ({ getVault: () => ({ state: () => ({ kind: "ready", bytes: phone.modelBytes }) }) }));
vi.mock("./prefs", () => ({ loadPrefs: () => ({}), savePrefs() {}, writeDevSnapshot() {} }));
vi.mock("./signals", () => ({
  MEMORY_RECOVERY_MS: 30_000,
  memoryHealthy: () => !phone.memory?.lowMemory,
  setCurrentSignals() {},
  snapshot: () => phone.memory,
  readSignals: async (): Promise<RawSignals> => ({
    battery: { level: 0.8, state: "unplugged", lowPowerMode: false },
    thermal: "nominal",
    memoryPressure: "normal",
    powerSource: "battery",
    deviceClass: "phone",
    ramGB: 6,
    baseThreads: 4,
  }),
  subscribeSignals: (l: (p: Partial<RawSignals>) => void) => {
    signals.onPatch = l;
    return () => undefined;
  },
}));
vi.mock("../engine", () => ({
  getEngineState: () => engine.state,
  getLoadedModelId: () => (engine.state === "loaded" ? (engine.weights ?? engine.model) : null),
  getUnloadReason: () => null,
  isGenerating: () => engine.generating,
  isWriting: () => false,
  loadSession: async () => undefined,
  noteBackground() {},
  noteForeground() {},
  peekEngine: () => ({ model: { id: engine.model }, engine: { stats: () => ({ tokPerSec: engine.tokPerSec }), capabilities: () => ({ holdsWeights: engine.holdsWeights }) } }),
  consumePausedByGuard: () => false,
  setGenerationCaps() {},
  setPauseCheck() {},
  stopGeneration: () => {
    engine.stops++;
    engine.guardStop = true;
  },
  subscribeActivity: (l: (busy: boolean) => void) => {
    engine.activity.add(l);
    return () => engine.activity.delete(l);
  },
  subscribeEngineState: () => () => undefined,
  switchModel: async (tier: string) => {
    engine.switches.push(tier);
    engine.model = tier;
    return true;
  },
  unloadSession: async (reason: string) => {
    engine.unloads.push(reason);
    engine.state = "unloaded";
  },
  wasStoppedByGuard: () => engine.guardStop,
}));

const freshGuard = async () => {
  vi.resetModules();
  return (await import("./guard")).getDeviceGuard();
};

const busy = (b: boolean) => {
  engine.generating = b;
  for (const l of engine.activity) l(b);
};
const settle = async (ms = 300) => {
  await vi.advanceTimersByTimeAsync(ms);
};

describe("the device guard after a memory switch (round 134E)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as { __DEV__?: boolean }).__DEV__ = false;
  });
  afterEach(() => vi.useRealTimers());

  it("stops the answer once for the warning, then lets the switched model answer the next message", async () => {
    const guard = await freshGuard();
    guard.setAvailableTiers(() => ["instant", "fast"]);
    guard.subscribe(() => undefined);
    await settle();
    busy(true);
    signals.onPatch?.({ memoryPressure: "warning" });
    await settle();
    expect(engine.stops).toBe(1);
    expect(engine.unloads).toEqual(["memory"]);
    busy(false);
    await settle();
    expect(engine.switches).toEqual(["instant"]);
    expect(guard.getState()?.recommendation.headline).toBe("device.memory.switched");

    /* The next message, well inside the memory hold: Instant loads and generates, and nothing stops or unloads it. */
    engine.guardStop = false;
    engine.state = "loaded";
    busy(true);
    await settle(6_000);
    expect(engine.stops).toBe(1);
    expect(engine.unloads).toEqual(["memory"]);

    /* It finished on Instant: the "Ran out of memory" line has said what it had to. */
    busy(false);
    await settle();
    expect(guard.getState()?.recommendation.headline).toBeNull();

    /* A fresh warning is acted on again, and its line is back. */
    busy(true);
    signals.onPatch?.({ memoryPressure: "warning" });
    await settle();
    expect(engine.stops).toBe(2);
    expect(engine.unloads).toEqual(["memory", "memory"]);
    expect(guard.getState()?.recommendation.headline).toBe("device.memory.switched");
    busy(false);
  });

  /* Round 134J: build 40, J6. The answer running across the switch was credited to Instant and retired the line at once. */
  it("keeps the out-of-memory line through an answer still on the old weights, and retires it on the next one", async () => {
    Object.assign(engine, { model: "fast", state: "loaded", guardStop: false, stops: 0, unloads: [], switches: [], weights: null });
    engine.activity.clear();
    const guard = await freshGuard();
    guard.setAvailableTiers(() => ["instant", "fast"]);
    guard.subscribe(() => undefined);
    await settle();
    busy(true);
    signals.onPatch?.({ memoryPressure: "warning" });
    await settle();
    busy(false);
    await settle();
    expect(engine.switches).toEqual(["instant"]);
    const line = () => guard.getState()?.recommendation.headline ?? null;
    expect(line()).toBe("device.memory.switched");

    /* An answer still on the Fast weights, after the engine already names Instant, is not Instant's answer. */
    engine.guardStop = false;
    engine.state = "loaded";
    engine.weights = "fast";
    busy(true);
    busy(false);
    await settle();
    expect(line()).toBe("device.memory.switched");

    /* The next message's answer has read it. */
    engine.weights = null;
    busy(true);
    busy(false);
    await settle();
    expect(line()).toBeNull();
  });
});

/* OnePlus 6T with a 3.5 GB model on the graphics chip: 0.4 to 0.6 GB stay free, and Android 11 warns for as long as it is loaded. */
describe("an engine that keeps the weights in its own memory", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as { __DEV__?: boolean }).__DEV__ = false;
    Object.assign(engine, { model: "writer-e4b", weights: null, state: "loaded", generating: false, guardStop: false, stops: 0, unloads: [], switches: [], holdsWeights: true });
    Object.assign(phone, { modelBytes: 3.5 * GB, memory: { availMem: 0.5 * GB, threshold: 0.27 * GB, lowMemory: false } });
  });
  afterEach(() => {
    vi.useRealTimers();
    Object.assign(phone, { modelBytes: 1, memory: null });
  });

  const answering = async () => {
    const guard = await freshGuard();
    guard.setAvailableTiers(() => ["instant"]);
    guard.subscribe(() => undefined);
    await settle();
    busy(true);
    return guard;
  };

  it("goes on answering while the phone has little left but enough", async () => {
    const guard = await answering();
    signals.onPatch?.({ memoryPressure: "critical" });
    await settle(60_000);
    expect(engine.stops).toBe(0);
    expect(engine.unloads).toEqual([]);
    expect(guard.getState()?.recommendation.headline).toBeNull();
  });

  it("stops and lets go when the phone itself says that memory is low", async () => {
    await answering();
    phone.memory!.lowMemory = true;
    signals.onPatch?.({ memoryPressure: "critical" });
    await settle();
    expect(engine.stops).toBe(1);
    expect(engine.unloads).toEqual(["memory"]);
  });

  it("is stopped by the same warning when the weights are only a mapped file", async () => {
    engine.holdsWeights = false;
    await answering();
    signals.onPatch?.({ memoryPressure: "critical" });
    await settle();
    expect(engine.stops).toBe(1);
  });
});
