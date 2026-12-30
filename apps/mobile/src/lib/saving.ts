import { useMemo, useState } from "react";
import { oneAtATime } from "./oneAtATime";

export type Save = (work: () => unknown, then?: () => void) => Promise<void>;

/** Writes one change at a time and goes on only once it is written; what could not be written is told and stays where it was typed. */
export function saving(say: (failed: boolean) => void, working: (now: boolean) => void = () => undefined): Save {
  const once = oneAtATime();
  return (work, then) =>
    once(async () => {
      say(false);
      working(true);
      try {
        await work();
      } catch (e: unknown) {
        console.warn("[save]", e);
        return say(true);
      } finally {
        working(false);
      }
      then?.();
    });
}

export function useSaving(): { failed: boolean; busy: boolean; save: Save; forget: () => void } {
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = useMemo(() => saving(setFailed, setBusy), []);
  return { failed, busy, save, forget: () => setFailed(false) };
}
