import { useRef, useState } from "react";
import { useRouter } from "expo-router";
import type { RecordingOrigin } from "@inborn/core";
import { useAppServices } from "../../services/AppServices";
import { useRecordings } from "../../recordings";
import { freeDiskBytes } from "../../vault/device";
import { requestMicPermission } from "../../voice/dictation";

export type RecordStage = { kind: "consent" | "denied" | "full" | "failed" | "noSound" | "unreadable" } | { kind: "space"; minutes: number };

/** One's own voice, or a conversation other people have a say in. */
export type RecordKind = Extract<RecordingOrigin, "mic" | "dictation">;

/* 16 kHz mono PCM, and the reserve the recorder itself never writes into (modules/recorder). */
const BYTES_PER_MINUTE = 16_000 * 2 * 60;
const RESERVE_BYTES = 40e6;
const TIGHT_MINUTES = 60;

export const recordingMinutesLeft = (freeBytes: number): number => Math.max(0, Math.floor((freeBytes - RESERVE_BYTES) / BYTES_PER_MINUTE));

export interface RecordFlow {
  /** What stands between the tap and the recording; null while nothing does. */
  stage: RecordStage | null;
  begin(kind: RecordKind): void;
  /** The same recording once more, after what stood in its way. */
  retry(): void;
  /** Takes the sound out of an audio or video file; the new item's id, or null with the reason in `stage`. */
  importAudio(file: { uri: string; name: string }): Promise<string | null>;
  /** The person said the others agreed. */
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
  const kind = useRef<RecordKind>("dictation");
  const form = prefs.dictationForm;

  const start = async (tightIsFine: boolean) => {
    if (!service || starting.current) return;
    starting.current = true;
    setStage(null);
    try {
      if (!(await requestMicPermission())) return setStage({ kind: "denied" });
      const minutes = recordingMinutesLeft(freeDiskBytes());
      if (!tightIsFine && minutes > 0 && minutes < TIGHT_MINUTES) return setStage({ kind: "space", minutes });
      await service.start(kind.current, kind.current === "dictation" && form !== "clean" ? form : null);
      router.push("/recording");
    } catch (e: unknown) {
      const code = (e as { code?: string }).code;
      if (code === "ERR_BUSY") router.push("/recording");
      else setStage({ kind: code === "ERR_SPACE" ? "full" : "failed" });
    } finally {
      starting.current = false;
    }
  };

  const importAudio = async (file: { uri: string; name: string }) => {
    if (!service) return null;
    try {
      return await service.importAudio(file.uri, file.name);
    } catch (e: unknown) {
      const code = (e as { code?: string }).code;
      if (code !== "ERR_BUSY" && code !== "ERR_CANCELLED") setStage({ kind: code === "ERR_SPACE" ? "full" : code === "ERR_NO_AUDIO" ? "noSound" : "unreadable" });
      return null;
    }
  };

  return {
    stage,
    importAudio,
    begin: (next) => {
      kind.current = next;
      if (next === "mic" && !prefs.toldAboutRecording) setStage({ kind: "consent" });
      else void start(false);
    },
    retry: () => void start(false),
    told: () => {
      updatePrefs({ toldAboutRecording: true });
      void start(false);
    },
    anyway: () => void start(true),
    close: () => setStage(null),
  };
}
