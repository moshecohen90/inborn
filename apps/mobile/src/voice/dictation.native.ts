import { Platform } from "react-native";
import { ExpoSpeechRecognitionModule, type ExpoSpeechRecognitionErrorCode } from "expo-speech-recognition";
import { normalizeLocale } from "@inborn/core";

/**
 * System dictation (spec §7.4, §5.6): the OS recogniser with the on-device flag forced on.
 * - iOS: `requiresOnDeviceRecognition`. Apple ignores the flag for a language it cannot write down on the phone, so
 *   our patch of the library ends the session there with "service-not-allowed" instead (patches/expo-speech-recognition).
 * - Android 13+: the on-device service, and only for a locale whose offline pack is on the phone; without the pack
 *   Google's service would try the network.
 * Everywhere else the speech model inside the app takes over (whisper.native.ts).
 */
/* Android also reports "client" (the on-device service has no pack for the locale), "speech-timeout", "too-many-requests", "unknown". */
export type DictationErrorCode = ExpoSpeechRecognitionErrorCode | "client" | "speech-timeout" | "too-many-requests" | "unknown" | "offline-model-missing" | "unsupported";

export interface DictationHandle {
  /** Ends the session and asks for the final result. */
  stop(): void;
  /** Ends the session without a final result. */
  abort(): void;
}

export interface DictationCallbacks {
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onEnd: () => void;
  onError: (code: DictationErrorCode, message: string) => void;
}

const ANDROID_ON_DEVICE_SERVICE = "com.google.android.as";
const androidSupported = Platform.OS === "android" && (Platform.Version as number) >= 33;

export const systemDictationSupported = (): boolean => Platform.OS === "ios" || androidSupported;

/** Whether the OS can write down this locale without the network. */
export async function systemDictationOnDevice(locale: string): Promise<boolean> {
  if (!systemDictationSupported()) return false;
  try {
    if (!ExpoSpeechRecognitionModule.isRecognitionAvailable() || !ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()) return false;
    const wanted = normalizeLocale(locale).toLowerCase().split("-")[0]!;
    const { installedLocales, locales } = await ExpoSpeechRecognitionModule.getSupportedLocales(Platform.OS === "android" ? { androidRecognitionServicePackage: ANDROID_ON_DEVICE_SERVICE } : {});
    /* Android lists downloaded packs. iOS lists every language it knows, on the phone or not; the patched start settles it. */
    const pool = Platform.OS === "ios" && !installedLocales.length ? locales : installedLocales;
    return pool.some((l) => l.replace("_", "-").toLowerCase().split("-")[0] === wanted);
  } catch (e: unknown) {
    console.warn("[voice] dictation status", e);
    return false;
  }
}

export async function requestMicPermission(): Promise<boolean> {
  const r = await ExpoSpeechRecognitionModule.requestMicrophonePermissionsAsync();
  return r.granted;
}

export async function requestDictationPermission(): Promise<boolean> {
  const r = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
  return r.granted;
}

export function startSystemDictation(locale: string, cb: DictationCallbacks): DictationHandle {
  const subs = [
    ExpoSpeechRecognitionModule.addListener("result", (e) => {
      const text = e.results[0]?.transcript ?? "";
      if (e.isFinal) cb.onFinal(text);
      else cb.onInterim(text);
    }),
    ExpoSpeechRecognitionModule.addListener("error", (e) => cb.onError(e.error, e.message)),
    ExpoSpeechRecognitionModule.addListener("end", () => {
      for (const s of subs) s.remove();
      cb.onEnd();
    }),
  ];
  ExpoSpeechRecognitionModule.start({
    lang: normalizeLocale(locale),
    interimResults: true,
    continuous: true,
    maxAlternatives: 1,
    addsPunctuation: true,
    /* The one non-negotiable flag (spec §7.4 "on-device flag mandatory"). */
    requiresOnDeviceRecognition: true,
    ...(Platform.OS === "android" ? { androidRecognitionServicePackage: ANDROID_ON_DEVICE_SERVICE, androidIntentOptions: { EXTRA_LANGUAGE_MODEL: "free_form" as const } } : { iosTaskHint: "dictation" as const }),
  });
  return {
    stop: () => ExpoSpeechRecognitionModule.stop(),
    abort: () => ExpoSpeechRecognitionModule.abort(),
  };
}
