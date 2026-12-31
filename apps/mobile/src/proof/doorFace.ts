import type { SealState } from "../components/Seal";
import type { Reading } from "./reading";

export interface DoorFace {
  ring: SealState;
  key: string;
  /** Bytes, only where they were really counted. */
  sent: number | null;
  fetching: boolean;
}

/** The line at the foot of the main screen. A device that cannot count its own bytes gets no number, and a count that could not be read is never a zero. */
export function doorFace(counter: boolean, r: Reading): DoorFace {
  if (counter) {
    if (r.sent === null) return { ring: "loading", key: "home.proof", sent: null, fetching: false };
    return { ring: r.broken ? "unsealed" : "sealed", key: "home.sent", sent: r.sent, fetching: false };
  }
  if (r.broken) return { ring: "unsealed", key: "proof.unsealed", sent: null, fetching: false };
  if (r.fetching) return { ring: "loading", key: "home.downloading", sent: null, fetching: true };
  return { ring: "sealed", key: "home.proof", sent: null, fetching: false };
}
