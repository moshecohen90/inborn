import { useRef, useState } from "react";
import { PermissionsAndroid, Platform } from "react-native";
import { useRouter } from "expo-router";
import type { RecordingOrigin } from "@inborn/core";
import { useAppServices } from "../../services/AppServices";
import { useRecordings } from "../../recordings";
import { freeDiskBytes } from "../../vault/device";
import { requestMicPermission } from "../../voice/dictation";
import { recordingSpace } from "./space";

export type RecordStage = { kind: "consent" | "denied" | "full" | "failed" | "noSound" | "unreadable" } | { kind: "space"; minutes: number };

/** One's own voice, or a conversation other people have a say in. */
export type RecordKind = Extract<RecordingOrigin, "mic" | "dictation">;

export interface RecordFlow {
  /** What stands between the tap and the recording; null while nothing does. */
  stage: RecordStage | null;
  begin(kind: RecordKind): void;
  /** The same recording once more, after what stood in its way. */
  retry(): void;
  /** Takes the sound out of an audio or video file; the new item's id, or null with the reason in `stage`. `into` when it does not belong in the open folder. */
  importAudio(file: { uri: string; name: string }, into?: string | null): Promise<string | null>;
  /** The person said the others agreed; asked before every conversation, each has other people in it. */
  told(): void;
  anyway(): void;
  close(): void;
}

/* The recorder and the writing after it are seen in a notification; Android shows the question twice at most and then answers by itself. */
const allowNotification = async () => {
  if (Platform.OS === "android" && Number(Platform.Version) >= 33) await PermissionsAndroid.request("android.permission.POST_NOTIFICATIONS");
};

/** `folder`: where what is recorded goes. */
export function useRecord(folder: string | null): RecordFlow {
  const { service } = useRecordings();
  const { prefs } = useAppServices();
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
      const space = recordingSpace(freeDiskBytes());
      if (space && !(tightIsFine && space.kind === "space")) return setStage(space);
      await allowNotification();
      await service.start(kind.current, kind.current === "dictation" && form !== "clean" ? form : null, folder);
      router.push("/recording");
    } catch (e: unknown) {
      const code = (e as { code?: string }).code;
      if (code === "ERR_BUSY") router.push("/recording");
      else setStage({ kind: code === "ERR_SPACE" ? "full" : "failed" });
    } finally {
      starting.current = false;
    }
  };

  const importAudio = async (file: { uri: string; name: string }, into = folder) => {
    if (!service) return null;
    try {
      await allowNotification();
      return await service.importAudio(file.uri, file.name, into);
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
      if (next === "mic") setStage({ kind: "consent" });
      else void start(false);
    },
    retry: () => void start(false),
    told: () => void start(false),
    anyway: () => void start(true),
    close: () => setStage(null),
  };
}
