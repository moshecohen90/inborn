import { formatBytes } from "@inborn/core";
import type { SealState } from "../components/Seal";
import type { Reading } from "./reading";

/** What the big proof ring says. Every word is a string key; a number is there only when something was counted. */
export interface RingFace {
  ring: SealState;
  value: string | null;
  tone: "sealed" | "danger" | "text";
  name: string;
  since: string | null;
  why: string | null;
}

/** `opening`: the first screens, where a device that cannot count its own bytes shows the mark and no number. */
export function ringFace(counter: boolean, r: Reading, opening: boolean): RingFace {
  if (counter) {
    if (r.sent === null) return { ring: "loading", value: null, tone: "text", name: "proof.unmeasured", since: null, why: "proof.unmeasured.why" };
    return { ring: r.broken ? "unsealed" : "sealed", value: formatBytes(r.sent), tone: r.broken ? "danger" : "sealed", name: "proof.sentTo", since: "proof.since.counted", why: null };
  }
  const ring: SealState = r.broken ? "unsealed" : "sealed";
  if (opening || r.broken) return { ring, value: null, tone: "text", name: r.broken ? "proof.unsealed" : "home.stays", since: null, why: null };
  return { ring, value: String(r.downloads), tone: r.downloads ? "text" : "sealed", name: "proof.connectionsOpened", since: "proof.since.opened", why: null };
}
