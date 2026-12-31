import type { SealState } from "../components/Seal";

export interface SentForm {
  key: "sent.live" | "sent.done" | "sent.live.here" | "sent.done.here" | "sent.done.unmeasured" | "sent.done.download";
  ring: SealState;
  /** The text carries a number that was really read. */
  counted: boolean;
}

/** Which line stands under an answer; null = none. A device that cannot count the app's bytes never shows a number, and a failed reading is never a zero. */
export function sentForm(counts: boolean, sent: number | null | undefined, live: boolean, downloading: boolean): SentForm | null {
  if (!counts) {
    if (downloading) return { key: "sent.done.download", ring: "loading", counted: false };
    return { key: live ? "sent.live.here" : "sent.done.here", ring: live ? "generating" : "sealed", counted: false };
  }
  if (sent === undefined) return null;
  if (sent === null) return { key: live ? "sent.live.here" : "sent.done.unmeasured", ring: "loading", counted: false };
  return { key: live ? "sent.live" : "sent.done", ring: sent > 0 ? "unsealed" : live ? "generating" : "sealed", counted: true };
}
