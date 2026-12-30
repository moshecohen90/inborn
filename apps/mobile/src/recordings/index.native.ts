import { AppState, Platform } from "react-native";
import { getLocales } from "expo-localization";
import { i18next, shippedLocale } from "@inborn/i18n";
import { SqlRecordingStore } from "@inborn/core";
import { onRecorder, recorder } from "../../modules/recorder";
import { setMakeWay, subscribeActivity } from "../engine";
import { DEV_TIER } from "../licence/devFlags";
import { clearOutgoing } from "../lib/share";
import { getLicence, licenceIfStarted } from "../licence/licence";
import { sentence } from "../lock/lockCopy";
import { openKeyedDb } from "../storage/keyedDb";
import { downloadAwake } from "../vault/keepAwake";
import { getVault } from "../vault/store";
import { awakeWhileWriting } from "./awake";
import { setRecordings } from "./current";
import { getEars } from "./ears";
import { examples } from "./examples";
import { recordingFiles } from "./files";
import { RecordingsService } from "./service";
import { toTraditional } from "./traditional";
import { phoneWriter, QUIET_MS } from "./writer";

export { getRecordings, useRecordings } from "./current";

const t = (key: string) => i18next.t(key);

const words = () => ({
  channel: t("recorder.channel"),
  recording: t("recorder.recording"),
  silenced: t("record.silenced"),
  paused: t("recorder.paused"),
  working: t("recorder.working"),
  pause: t("recorder.pause"),
  resume: t("recorder.resume"),
  stop: t("recorder.stop"),
});

const dateTitle = (at: number) => sentence(new Intl.DateTimeFormat(i18next.language, { weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(at)));

const readsTraditional = () => [i18next.language, ...getLocales().map((l) => l.languageTag)].some((tag) => shippedLocale(tag) === "zh-Hant");

let opened: Promise<() => Promise<void>> | null = null;

/** The list is there when this resolves true; a recording cut off by a crash is repaired after it. */
export async function openRecordings(): Promise<boolean> {
  if (!recorder) return true;
  opened ??= start(recorder);
  return opened.then(
    () => true,
    (e: unknown) => {
      opened = null;
      console.warn("[recordings] not available", e);
      return false;
    },
  );
}

async function start(mic: NonNullable<typeof recorder>): Promise<() => Promise<void>> {
  clearOutgoing();
  const db = await openKeyedDb();
  let service: RecordingsService;
  try {
    service = new RecordingsService({
      store: await SqlRecordingStore.open(db.driver),
      mic,
      onMic: (l) => {
        const off = [onRecorder("onState", l.state), onRecorder("onLevel", (e) => l.level(e.durationMs)), onRecorder("onImport", (e) => l.imported(e.share)), onRecorder("onStopWork", l.stopWork)];
        return () => off.forEach((f) => f());
      },
      ears: getEars(),
      files: recordingFiles,
      writer: phoneWriter,
      tier: () => DEV_TIER ?? licenceIfStarted()?.tier ?? "free",
      words,
      dateTitle,
      inTheirScript: (text) => (readsTraditional() ? toTraditional(text) : text),
    });
    await service.load();
    await service.addExamples(examples).catch((e: unknown) => console.warn("[recordings] examples", e));
  } catch (e: unknown) {
    await db.close();
    throw e;
  }
  setRecordings(service);
  const off = connect(service);
  void service.open().catch((e: unknown) => console.warn("[recordings] open", e));
  return async () => {
    off();
    setRecordings(null);
    await service.close();
    await db.close();
  };
}

/** Everything outside this folder that lets the worker start, or makes it stop. */
function connect(service: RecordingsService): () => void {
  let quiet: ReturnType<typeof setTimeout> | null = null;
  let offLicence: (() => void) | null = null;
  let over = false;
  setMakeWay(() => service.yieldToChat());
  const off = [
    subscribeActivity((busy) => {
      if (quiet) clearTimeout(quiet);
      quiet = busy ? null : setTimeout(service.poke, QUIET_MS + 1000);
      /* In the background Android holds timers back, and nobody is waiting for the chat there. */
      if (!busy && AppState.currentState !== "active") service.poke();
    }),
    getVault().subscribe(service.poke),
    ...(Platform.OS === "ios" ? [awakeWhileWriting(service, downloadAwake)] : []),
  ];
  const app = AppState.addEventListener("change", (s) => {
    if (s === "active") service.look();
    /* iOS kills an app that uses the graphics chip from the background; Android has the foreground service. */
    else if (s === "background" && Platform.OS === "ios") void service.rest();
    else if (s === "background") service.poke();
  });
  void getLicence().then((m) => {
    if (!over) offLicence = m.subscribe(() => service.look());
  });
  return () => {
    over = true;
    setMakeWay(null);
    if (quiet) clearTimeout(quiet);
    for (const f of off) f();
    offLicence?.();
    app.remove();
  };
}

/** Delete everything: the worker stops and the database file is let go before it is deleted. */
export async function closeRecordings(): Promise<void> {
  const was = opened;
  opened = null;
  const close = await was?.catch(() => null);
  await close?.();
}
