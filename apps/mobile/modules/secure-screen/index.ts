import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

interface NativeSecureScreen {
  setSecure(secure: boolean): Promise<void>;
  isSecure(): boolean;
  isCaptured(): boolean;
  hidesInRecents(): boolean;
  setHiddenInRecents(hidden: boolean): Promise<void>;
  copyPrivately(text: string): Promise<void>;
  addListener?(event: "onCapturedChange", listener: (e: { captured: boolean }) => void): { remove(): void };
}

const native = requireOptionalNativeModule<NativeSecureScreen>("SecureScreen");

/** Android: FLAG_SECURE on the activity window. iOS/web: no-op (iOS has no API to block a screenshot). */
export async function setSecure(secure: boolean): Promise<boolean> {
  if (!native) return false;
  await native.setSecure(secure);
  return true;
}

export const canBlockScreenshots = (): boolean => Platform.OS === "android" && native !== null;

/** Android 13+: an empty preview in recent apps while screenshots stay possible; before that only `setSecure` empties it. */
export const hidesInRecents = (): boolean => native?.hidesInRecents() ?? false;

export async function setHiddenInRecents(hidden: boolean): Promise<void> {
  if (hidesInRecents()) await native?.setHiddenInRecents(hidden);
}

/** A copy that stays on this device (iOS: no Universal Clipboard) and is not shown in the system's copy preview (Android 13+). False: not available here. */
export async function copyPrivately(text: string): Promise<boolean> {
  if (!native) return false;
  await native.copyPrivately(text);
  return true;
}

/** iOS: true while the screen is mirrored or recorded (UIScreen.isCaptured). Elsewhere always false. */
export function isCaptured(): boolean {
  return native?.isCaptured() ?? false;
}

export function onCapturedChange(listener: (captured: boolean) => void): () => void {
  const sub = native?.addListener?.("onCapturedChange", (e) => listener(e.captured));
  return () => sub?.remove();
}
