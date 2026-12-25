import { Platform } from "react-native";
import type { BiometricKind } from "@inborn/core";

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** The system names its sensor in lower case ("fingerprint or face"), and these sentences open with it. */
export const sentence = (text: string): string => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/** S53: the passcode variant reads as its own sentence instead of "a passcode opens Inborn". */
export function lockCopy(t: Translate, kind: BiometricKind, label: string, inBrowser = Platform.OS === "web"): { require: string; explain: string } {
  /* No app switcher to hide from in a browser (F380). */
  const web = inBrowser ? ".web" : "";
  if (kind === "passcode") return { require: t("lock.require.passcode"), explain: t(`lock.explain.passcode${web}`) };
  return { require: t("lock.require", { biometric: label }), explain: sentence(t(`lock.explain${web}`, { biometric: label })) };
}

export const timeoutLabel = (t: Translate, sec: number): string => (sec === 0 ? t("lock.timeout.now") : t("lock.timeout.minutes", { count: sec / 60 }));
