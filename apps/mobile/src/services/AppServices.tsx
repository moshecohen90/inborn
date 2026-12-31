import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import { getLocales } from "expo-localization";
import { i18next, initI18n } from "@inborn/i18n";
import { deviceNoun } from "../lib/deviceNoun";
import { drafts } from "../lib/drafts";
import { forgetPausedChat } from "../lib/pausedTurn";
import { getLibrary, resetLibrary, retireLibrary } from "../documents/library";
import { closeRecordings, getRecordings, openRecordings } from "../recordings";
import { setClipboardExpiry, watchClipboardReturn } from "../lib/clipboard";
import { textFile } from "../lib/share";
import { captionOf } from "../share/caption";
import { accumulate, ChatStore, InMemoryChatRepository, NetworkLog, type Chat, type ChatRepository, type DeliverySource, type SharedFile, type SharePayload, type TransferRecord, writeSizesFor } from "@inborn/core";
import { prepareEngine, type Engine } from "../adapters";
import { getEngine, hasSessionOverride, isGenerating, resetEngine, subscribeActivity, subscribeEngineState } from "../engine";
import { getVault } from "../vault/store";
import { doneDelivery } from "../proof/deliveryLine";
import { applyBootFloor, startDeviceGuard } from "../device/boot";
import { getDeviceGuard } from "../device/guard";
import { openPersistentStorage } from "../storage/persistent";
import type { PersistenceKind } from "../storage/types";
import { wipe, type WipeOptions } from "../storage/wipe";
import { reportWipeLeft } from "../storage/wipeNotice";
import { getLicence, rekeyLicence, wipeLicence } from "../licence";
import { useAppLock, type AppLock } from "../lock/useAppLock";
import { isCaptured, onCapturedChange, setHiddenInRecents, setSecure } from "../../modules/secure-screen";
import { meterKind, sample, type MeterKind } from "../proof/meterSource";
import { priorTransfers } from "../proof/webDelivery";
import { drainTransfers, subscribeTransfers } from "../proof/transfers";
import type { SealState } from "../components/Seal";
import { bytesSince } from "../proof/countSent";
import { readProof, type Reading } from "../proof/reading";
import { defaultPrefs, mergePrefs, type Prefs } from "./prefsTypes";
import { deletePrefs, readPrefsRaw, writePrefsRaw } from "./prefsStore";
import { applyThemeMode } from "./theme";
import { RETENTION_TICK_MS, runRetention } from "./retention";
import { createBootGate } from "./bootGate";

/** `key` remounts the chat screen whenever a different conversation is opened. */
export interface ActiveChat {
  id: string | null;
  key: number;
  /** What another app shared in (§7.7); the chat screen consumes it once it is ready and clears it. */
  seed?: SharePayload;
}

/** Filled by the vault stream while the store/system delivers a model (§8.8 "model delivering"). */
export interface DeliveryState {
  id: string;
  status: "idle" | "delivering" | "verifying" | "done" | "failed";
  progress: number;
  totalBytes: number;
  /** Where the bytes came from, so the Proof screen names the real source instead of guessing from the platform (F206). */
  source: DeliverySource;
  /** No connection: the bytes wait and start by themselves when it is back. */
  waiting?: boolean;
}

export interface Meter {
  out: number;
  in: number;
  connections: number;
  kind: MeterKind;
  /** False while Android's own counter gives no reading: the totals are then the last known ones, not a measurement. */
  measured: boolean;
  since: number;
}

export interface AppServices {
  store: ChatStore;
  storageKind: PersistenceKind;
  engine: Engine;
  notOpened: boolean;
  /** Closes what is half open and tries the storage again. */
  openAgain(): Promise<void>;
  prefs: Prefs;
  updatePrefs(patch: Partial<Prefs> | ((p: Prefs) => Partial<Prefs>)): void;
  lock: AppLock;
  /** Screen is being mirrored or recorded (iOS). */
  captured: boolean;
  sealState: SealState;
  networkLog: NetworkLog;
  meter: Meter;
  /** The one number and verdict every proof on screen reads. */
  reading: Reading;
  active: ActiveChat;
  openChat(chat: Chat): void;
  newChat(): void;
  chatCreated(id: string): void;
  chatsDeleted(ids: readonly string[]): void;
  /** Bumped when chats vanish outside the drawer (auto-delete): a mounted drawer refreshes its list. */
  chatsVersion: number;
  /** A share-sheet / "Ask Inborn" item (§7.7, S43): text starts a fresh chat; true for files, which become items of the list on the first screen. */
  openShared(payload: SharePayload): boolean;
  seedConsumed(): void;
  /** Files shared in that the first screen has not taken yet. */
  arrivals: readonly SharedFile[];
  arrivalsTaken(): void;
  /** The vault changed the default model (or one just arrived): pick the engine up again; callers remount the chat. */
  modelChanged(): void;
  /** The §7.8 advice card switched the default model: the same chat remounts and loads it. */
  reloadChat(): void;
  /** Starts counting what leaves the device; each call of the result reads the count again. */
  watchSent(): () => number | null;
  delivery: DeliveryState | null;
  setDelivery(d: DeliveryState | null): void;
  /** §8.8: hand the chat to Instant while the device is hot / low; `switchBack` returns to the model in use before. */
  switchToInstant(): void;
  switchBack(): void;
  continueGeneration(): void;
  /** Emergency wipe, then a fresh boot (new key, new database). */
  wipeAll(opts: WipeOptions): Promise<void>;
}

const Ctx = createContext<AppServices | null>(null);

export function useAppServices(): AppServices {
  const s = useContext(Ctx);
  if (!s) throw new Error("useAppServices outside <AppServicesProvider>");
  return s;
}

interface Booted {
  store: ChatStore;
  storageKind: PersistenceKind;
  engine: Engine;
  /** What is kept on this phone could not be opened; nothing of it was deleted. */
  notOpened: boolean;
}

async function boot(prefs: Prefs): Promise<Booted> {
  const tags = getLocales().map((l) => l.languageTag);
  await Promise.all([initI18n(prefs.locale ?? tags[0] ?? "en", tags, { device: deviceNoun() }), prepareEngine().catch((e: unknown) => console.warn("[engine] prepare", e))]);
  writeSizesFor(i18next.language);
  i18next.on("languageChanged", writeSizesFor);
  startDeviceGuard();
  await applyBootFloor().catch((e: unknown) => console.warn("[device] boot floor", e));
  let repository: ChatRepository;
  let storageKind: PersistenceKind;
  let notOpened: boolean;
  try {
    const opened = await openPersistentStorage();
    repository = opened.repository;
    storageKind = opened.kind;
    notOpened = !(await openRecordings());
  } catch (e: unknown) {
    console.warn("Encrypted storage unavailable; chats stay in memory for this run.", e);
    repository = new InMemoryChatRepository();
    storageKind = "memory";
    notOpened = Platform.OS !== "web";
  }
  return { store: new ChatStore(repository), storageKind, engine: getEngine(), notOpened };
}

const bootGate = createBootGate<Booted>();

const METER_POLL_MS = 2000;
const METER_WRITE_MS = 5000;
const OPENED_AT = Date.now();

/* A download the app itself runs is logged only when a file is whole, so until then "no connections" would be a guess. */
const downloading = () => Platform.OS !== "web" && getVault().entries().some(({ state }) => state.kind === "delivering" && !state.paused && !state.waitingForNetwork);

export function AppServicesProvider({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(() => mergePrefs(readPrefsRaw(), Date.now()));
  const [booted, setBooted] = useState<Booted | null>(null);
  const [generation, setGeneration] = useState(0);
  const [active, setActive] = useState<ActiveChat>({ id: null, key: 0 });
  const [arrivals, setArrivals] = useState<readonly SharedFile[]>([]);
  const [fetching, setFetching] = useState(false);
  const [delivery, setDelivery] = useState<DeliveryState | null>(null);
  const [captured, setCaptured] = useState(false);
  const [logTick, setLogTick] = useState(0);
  const [chatsVersion, setChatsVersion] = useState(0);
  const networkLog = useMemo(() => {
    const log = new NetworkLog();
    for (const r of [...priorTransfers(), ...prefs.transfers]) log.record(r);
    return log;
  }, []);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const activeRef = useRef(active);
  activeRef.current = active;
  const lastMeterWrite = useRef(0);
  const bootedRef = useRef(booted);
  bootedRef.current = booted;
  const swapping = useRef(false);
  const reloadQueued = useRef(false);

  /* A different default model (vault, §8.8 switch, a pack that just landed): unload, resolve again, remount the chat. */
  const reloadEngine = useCallback(async () => {
    if (swapping.current) return;
    swapping.current = true;
    try {
      await resetEngine();
      setBooted((b) => (b ? { ...b, engine: getEngine() } : b));
      setActive((a) => ({ ...a, key: a.key + 1 }));
    } finally {
      swapping.current = false;
    }
  }, []);

  /* A model swap never interrupts an answer (§6.5): while one streams, the reload waits for the engine to go idle. */
  const reloadWhenIdle = useCallback(() => {
    if (reloadQueued.current) return;
    if (!isGenerating()) return void reloadEngine();
    reloadQueued.current = true;
    const off = subscribeActivity((busy) => {
      if (busy) return;
      off();
      reloadQueued.current = false;
      void reloadEngine();
    });
  }, [reloadEngine]);

  const updatePrefs = useCallback((patch: Partial<Prefs> | ((p: Prefs) => Partial<Prefs>)) => {
    setPrefs((p) => {
      const next = { ...p, ...(typeof patch === "function" ? patch(p) : patch) };
      writePrefsRaw(next);
      return next;
    });
  }, []);

  useEffect(() => {
    applyThemeMode(prefs.themeMode);
  }, [prefs.themeMode]);

  // S52 › Security › clipboard expiry (§7.5): the copy helper holds the setting, so every copy site inherits it.
  useEffect(() => {
    setClipboardExpiry(prefs.clipboardExpirySec);
  }, [prefs.clipboardExpirySec]);
  useEffect(watchClipboardReturn, []);

  useEffect(() => {
    if (prefs.locale && i18next.isInitialized && i18next.language !== prefs.locale) void i18next.changeLanguage(prefs.locale);
  }, [prefs.locale]);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    setSecure(prefs.lock.screenshotProtection).catch((e: unknown) => console.warn("[screen] screenshots", e));
  }, [prefs.lock.screenshotProtection]);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    setHiddenInRecents(prefs.lock.hideInSwitcher).catch((e: unknown) => console.warn("[screen] recents", e));
  }, [prefs.lock.hideInSwitcher]);

  useEffect(() => {
    setCaptured(isCaptured());
    return onCapturedChange(setCaptured);
  }, []);

  // A guard switch changes the engine's model without a vault event; consumers reading engine.model re-render through this tick.
  useEffect(() => subscribeEngineState(() => setBooted((b) => (b ? { ...b } : b))), []);

  // §7.5 auto-delete: at start, on every return to the foreground, hourly while open, and at once when the setting changes.
  const store = booted?.store ?? null;
  const retentionRun = useRef<Promise<void> | null>(null);
  useEffect(() => {
    if (!store) return;
    const run = () => {
      const days = prefsRef.current.autoDeleteDays;
      // Two overlapping runs would open two SQLite transactions on one connection; the next tick re-checks anyway.
      if (!days || retentionRun.current) return;
      // The chat on screen is never pulled out from under the user (or a running answer); the next run after leaving it applies.
      const open = activeRef.current.id;
      if (__DEV__) console.log(`[retention] run · ${days} day(s) · open chat ${open ?? "none"}`);
      retentionRun.current = runRetention(store, days, open ? [open] : [])
        .then((ids) => {
          if (!ids.length) return;
          if (__DEV__) console.log(`[retention] deleted ${ids.length} chat(s) older than ${days} day(s): ${ids.join(", ")}`);
          drafts.forget(ids);
          setChatsVersion((v) => v + 1);
        })
        .catch((e: unknown) => console.warn("[retention]", e))
        .finally(() => {
          retentionRun.current = null;
        });
    };
    run();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") run();
    });
    const timer = setInterval(run, RETENTION_TICK_MS);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [store, prefs.autoDeleteDays]);

  useEffect(() => {
    let alive = true;
    bootGate
      .run(() => boot(prefsRef.current))
      .then((b) => {
        /* A shared boot may be older than this provider: the engine is read now, not when the boot began. */
        if (alive) setBooted({ ...b, engine: getEngine() });
        void getLicence()
          .then(() => rekeyLicence())
          .catch((e: unknown) => console.warn("[licence] start", e));
      })
      .catch((e: unknown) => console.error("boot failed", e));
    return () => {
      alive = false;
    };
  }, [generation]);

  const [counterReads, setCounterReads] = useState(() => meterKind() !== "counter" || sample() !== null);
  // Exit meter: fold the kernel counter into lifetime totals while in the foreground; persist at most every 5 s.
  useEffect(() => {
    if (meterKind() !== "counter") return;
    const tick = () => {
      if (AppState.currentState !== "active") return;
      const s = sample();
      setCounterReads(!!s);
      if (!s) return;
      const before = prefsRef.current.meter;
      const after = accumulate(before, s);
      if (after === before) return;
      const now = Date.now();
      setPrefs((p) => ({ ...p, meter: after }));
      if (now - lastMeterWrite.current >= METER_WRITE_MS) {
        lastMeterWrite.current = now;
        writePrefsRaw({ ...prefsRef.current, meter: after });
      }
    };
    tick();
    const id = setInterval(tick, METER_POLL_MS);
    return () => clearInterval(id);
  }, []);

  useEffect(() => networkLog.subscribe(() => setLogTick((n) => n + 1)), [networkLog]);

  // The vault's own requests (model bytes) reach the S50 log through the transfer bus.
  useEffect(() => {
    const keep = (r: TransferRecord) => {
      networkLog.record(r);
      updatePrefs((p) => ({ transfers: [...p.transfers, r] }));
    };
    drainTransfers().forEach(keep);
    return subscribeTransfers(keep);
  }, [networkLog, updatePrefs]);

  // The vault drives the §8.8 "delivering" strip and the seal; on first launch the fast-follow pack hot-swaps the engine when it lands.
  useEffect(() => {
    if (Platform.OS === "web" || !booted) return;
    const vault = getVault();
    const update = () => {
      const chat = vault.entries().filter((e) => e.model.role === "chat");
      const live = chat.find((e) => e.state.kind === "delivering" && !e.state.paused) ?? chat.find((e) => e.state.kind === "verifying");
      const next: DeliveryState | null = !live
        ? doneDelivery(vault.lastDelivery())
        : live.state.kind === "delivering"
          ? { id: live.model.id, status: "delivering", progress: live.state.bytes / Math.max(1, live.state.total || live.model.bytes), totalBytes: live.state.total || live.model.bytes, source: live.state.via, waiting: !!live.state.waitingForNetwork }
          : live.state.kind === "verifying"
            ? { id: live.model.id, status: "verifying", progress: 1, totalBytes: live.model.bytes, source: live.state.via }
            : null;
      setFetching(downloading());
      setDelivery((d) => (d?.status === next?.status && d?.id === next?.id && d?.waiting === next?.waiting && Math.round((d?.progress ?? 0) * 100) === Math.round((next?.progress ?? 0) * 100) ? d : next));
      /* Compared by file, not id: the vault re-resolves after every install ("fast" lands and outranks "instant"), while the engine keeps whatever it loaded at boot. A guard switch (§6.5) is a run-time override the vault must not undo. */
      const wanted = vault.activeModel()?.path;
      if (wanted && bootedRef.current && !hasSessionOverride() && bootedRef.current.engine.model.uri !== wanted) reloadWhenIdle();
    };
    update();
    return vault.subscribe(update);
  }, [booted, reloadWhenIdle]);

  const lockRef = useRef<AppLock | null>(null);
  const wipeAll = useCallback(async (opts: WipeOptions) => {
    /* A shared file still waiting in line would be taken into the empty app. */
    setArrivals([]);
    let whole = true;
    /* One thing that will not go never keeps the rest. */
    const step = async (name: string, work: () => unknown) => {
      try {
        await work();
      } catch (e: unknown) {
        whole = false;
        console.warn(`[wipe] ${name}`, e);
      }
    };
    await step("licence", wipeLicence);
    /* Closed first: expo-sqlite refuses to delete a cached open file, and the next boot would be handed the old handle on the unlinked one (QA F15). */
    await bootedRef.current?.store.close().catch((e: unknown) => console.warn("[storage] close before wipe", e));
    await closeRecordings().catch((e: unknown) => console.warn("[recordings] close before wipe", e));
    /* The library's jobs and records go before the files; the index's own connection closes inside wipe() (F419). */
    await step("documents", retireLibrary);
    await step("files", async () => {
      if ((await wipe(opts)).leftFiles) whole = false;
    });
    /* The vault and the engine still held the deleted models in memory; the next persist() wrote them back as installed. */
    await step("models", () => getVault().rescan());
    await step("engine", resetEngine);
    await step("library", resetLibrary);
    bootGate.next();
    await step("lock", () => lockRef.current?.refresh());
    const fresh = defaultPrefs(Date.now());
    await step("settings", () => {
      deletePrefs();
      writePrefsRaw(fresh);
    });
    setPrefs(fresh);
    networkLog.clear();
    drafts.clear();
    setActive({ id: null, key: 0 });
    setBooted(null);
    setGeneration((g) => g + 1);
    if (!whole) reportWipeLeft();
  }, [networkLog]);

  const openAgain = useCallback(async () => {
    await bootedRef.current?.store.close().catch((e: unknown) => console.warn("[storage] close before retry", e));
    await closeRecordings().catch((e: unknown) => console.warn("[recordings] close before retry", e));
    bootGate.next();
    setBooted(null);
    setGeneration((g) => g + 1);
  }, []);

  const lock = useAppLock({ prefs: prefs.lock, onWipe: () => wipeAll({ models: false }) });
  lockRef.current = lock;

  const watchSent = useCallback(() => (meterKind() === "counter" ? bytesSince(() => sample()?.tx ?? null) : () => null), []);

  const meter = useMemo<Meter>(() => {
    const kind = meterKind();
    const totals = networkLog.totals();
    if (kind === "counter") return { out: prefs.meter.outBytes, in: prefs.meter.inBytes, connections: totals.connections, kind, measured: counterReads, since: prefs.installedAt };
    const web = sample();
    return { out: totals.out, in: Math.max(totals.in, web?.rx ?? 0), connections: totals.connections, kind, measured: true, since: prefs.installedAt };
    // logTick re-runs this when the session log grows.
  }, [prefs.meter, prefs.installedAt, networkLog, logTick, counterReads]);

  const reading = useMemo(() => readProof(meter, networkLog.list(), OPENED_AT, fetching), [meter, networkLog, fetching]);

  const value = useMemo<AppServices | null>(() => {
    if (!booted) return null;
    return {
      ...booted,
      prefs,
      updatePrefs,
      lock,
      captured,
      /* No model yet and a pack on its way: the seal shows "delivering" until the engine hot-swaps (§8.8). */
      sealState: booted.engine.model.id === "null" && (delivery?.status === "delivering" || delivery?.status === "verifying") ? "loading" : reading.broken ? "unsealed" : "sealed",
      networkLog,
      meter,
      reading,
      watchSent,
      active,
      openChat: (chat) => setActive((a) => ({ id: chat.id, key: a.key + 1 })),
      newChat: () => {
        const files = drafts.forgetNew();
        if (files) getLibrary().detachAll(files);
        setActive((a) => ({ id: null, key: a.key + 1 }));
      },
      chatCreated: (id) => {
        setActive((a) => ({ ...a, id }));
        /* A chats list that stays mounted beside the chat (the §8.9 sidebar) has to see the new row; the pushed drawer reloads on mount anyway. */
        setChatsVersion((v) => v + 1);
      },
      openShared: (payload) => {
        if (payload.kind !== "files" || !getRecordings()) {
          setActive((a) => ({ id: null, key: a.key + 1, seed: payload }));
          return false;
        }
        setArrivals((q) => [...q, ...payload.files]);
        const caption = captionOf(payload);
        if (caption) {
          try {
            const file = textFile(caption.filename, caption.body);
            setArrivals((q) => [...q, file]);
          } catch (e: unknown) {
            console.warn("[share] caption", e);
          }
        }
        return true;
      },
      arrivals,
      arrivalsTaken: () => setArrivals([]),
      seedConsumed: () => setActive((a) => (a.seed ? { ...a, seed: undefined } : a)),
      chatsDeleted: (ids) => {
        ids.forEach(forgetPausedChat);
        drafts.forget(ids);
        setActive((a) => (a.id !== null && ids.includes(a.id) ? { id: null, key: a.key + 1 } : a));
        setChatsVersion((v) => v + 1);
      },
      chatsVersion,
      modelChanged: () => setBooted((b) => (b ? { ...b, engine: getEngine() } : b)),
      reloadChat: () => setActive((a) => ({ ...a, key: a.key + 1 })),
      delivery,
      setDelivery,
      /* The guard swaps the engine's model through its resolver for this run only; the vault's default is untouched (§6.5: it returns at the next launch). */
      switchToInstant: () => getDeviceGuard().switchToInstant(),
      switchBack: () => getDeviceGuard().switchBack(),
      continueGeneration: () => getDeviceGuard().continueGeneration(),
      wipeAll,
      openAgain,
    };
  }, [booted, prefs, updatePrefs, lock, captured, networkLog, meter, reading, watchSent, active, arrivals, delivery, wipeAll, openAgain, chatsVersion]);

  if (!value) return <>{fallback}</>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
