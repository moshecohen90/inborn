import { useRef, useState } from "react";
import { useRouter } from "expo-router";
import { useAppServices } from "../../services/AppServices";
import { useRecordings } from "../../recordings";
import { chooseFile } from "../../documents/chooseFile";
import { freeDiskBytes } from "../../vault/device";
import { requestMicPermission } from "../../voice/dictation";

export type RecordStage = { kind: "consent" | "denied" | "full" | "failed" | "noSound" | "unreadable" } | { kind: "space"; minutes: number };

/* 16 kHz mono PCM, and the reserve the recorder itself never writes into (modules/recorder). */
const BYTES_PER_MINUTE = 16_000 * 2 * 60;
const RESERVE_BYTES = 40e6;
const TIGHT_MINUTES = 60;
const AUDIO_TYPES = ["audio/*", "video/*"];

export const recordingMinutesLeft = (freeBytes: number): number => Math.max(0, Math.floor((freeBytes - RESERVE_BYTES) / BYTES_PER_MINUTE));

export interface RecordFlow {
  /** What stands between the tap and the recording; null while nothing does. */
  stage: RecordStage | null;
  begin(): void;
  /** Picks an audio or video file and opens its item once the sound is out of it. */
  openAudio(): Promise<void>;
  /** The person said the others know. */
  told(): void;
  anyway(): void;
  close(): void;
}

export function useRecord(): RecordFlow {
  const { service } = useRecordings();
  const { prefs, updatePrefs } = useAppServices();
  const router = useRouter();
  const [stage, setStage] = useState<RecordStage | null>(null);
  const starting = useRef(false);

  const start = async (tightIsFine: boolean) => {
    if (!service || starting.current) return;
    starting.current = true;
    setStage(null);
    try {
      if (!(await requestMicPermission())) return setStage({ kind: "denied" });
      const minutes = recordingMinutesLeft(freeDiskBytes());
      if (!tightIsFine && minutes > 0 && minutes < TIGHT_MINUTES) return setStage({ kind: "space", minutes });
      await service.start();
      router.push("/recording");
    } catch (e: unknown) {
      const code = (e as { code?: string }).code;
      if (code === "ERR_BUSY") router.push("/recording");
      else setStage({ kind: code === "ERR_SPACE" ? "full" : "failed" });
    } finally {
      starting.current = false;
    }
  };

  const openAudio = async () => {
    if (!service) return;
    try {
      const file = await chooseFile(AUDIO_TYPES);
      if (file) router.push({ pathname: "/item/[id]", params: { id: await service.importAudio(file.uri, file.name) } });
    } catch (e: unknown) {
      const code = (e as { code?: string }).code;
      if (code === "ERR_BUSY" || code === "ERR_CANCELLED") return;
      setStage({ kind: code === "ERR_SPACE" ? "full" : code === "ERR_NO_AUDIO" ? "noSound" : "unreadable" });
    }
  };

  return {
    stage,
    openAudio,
    begin: () => (prefs.toldAboutRecording ? void start(false) : setStage({ kind: "consent" })),
    told: () => {
      updatePrefs({ toldAboutRecording: true });
      void start(false);
    },
    anyway: () => void start(true),
    close: () => setStage(null),
  };
}
