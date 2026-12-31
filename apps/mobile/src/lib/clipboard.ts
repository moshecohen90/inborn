import { AppState, Platform } from "react-native";
import * as Clipboard from "expo-clipboard";
import { copyPrivately } from "../../modules/secure-screen";
import { ExpiringClipboard, type Pasteboard } from "./clipboardExpiry";

type WebClipboard = { writeText(t: string): Promise<void>; readText?(): Promise<string> };
const webClipboard = (): WebClipboard | undefined => (globalThis as { navigator?: { clipboard?: WebClipboard } }).navigator?.clipboard;

const web: Pasteboard = {
  write: async (t) => {
    await webClipboard()?.writeText(t);
  },
  read: async () => {
    const read = webClipboard()?.readText;
    if (!read) return null;
    if (!document.hasFocus()) return "";
    try {
      return await read.call(webClipboard());
    } catch {
      // Reading the clipboard is permission-gated in the browser; a refusal means we cannot prove the text is still ours.
      return null;
    }
  },
  clear: async () => {
    await webClipboard()?.writeText("");
  },
};

const native: Pasteboard = {
  write: async (t) => {
    if (!(await copyPrivately(t))) await Clipboard.setStringAsync(t);
  },
  read: async () => {
    if (AppState.currentState !== "active") return "";
    const text = await Clipboard.getStringAsync();
    /* iOS answers "" when the person refused the paste question, which must not be asked again; Android when another window has the focus. */
    return text === "" && Platform.OS === "ios" ? null : text;
  },
  clear: async () => {
    await Clipboard.setStringAsync("");
  },
};

/** Local pasteboard only (§7.5); the expiry timer is driven by the Security setting through `setClipboardExpiry`. */
const clipboard = new ExpiringClipboard(Platform.OS === "web" ? web : native);

/** S52 › Security › clipboard expiry: 0 = Off, otherwise clear the pasteboard this many seconds after a copy. */
export const setClipboardExpiry = (seconds: number): void => clipboard.setExpiry(seconds);

/** Clears a copy that ran out while the app was away, as soon as the pasteboard can be read again. */
export function watchClipboardReturn(): () => void {
  const back = () => clipboard.resume();
  if (Platform.OS === "web") {
    window.addEventListener("focus", back);
    return () => window.removeEventListener("focus", back);
  }
  /* Android reads the pasteboard only with window focus, which comes after "active". */
  const sub = Platform.OS === "android" ? AppState.addEventListener("focus", back) : AppState.addEventListener("change", (s) => (s === "active" ? back() : undefined));
  return () => sub.remove();
}

export const copyText = (text: string): Promise<void> => clipboard.copy(text);

/** Our own public words, meant to be pasted into another app: not marked private and never cleared. */
export async function copyPublic(text: string): Promise<void> {
  if (Platform.OS === "web") await webClipboard()?.writeText(text);
  else await Clipboard.setStringAsync(text);
}
