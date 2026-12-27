import { useMemo, useState } from "react";
import { oneAtATime } from "./oneAtATime";

export type Save = (work: () => unknown, then?: () => void) => Promise<void>;

/** Writes one change at a time and goes on only once it is written; what could not be written is told and stays where it was typed. */
export function saving(say: (failed: boolean) => void): Save {
  const once = oneAtATime();
  return (work, then) =>
    once(async () => {
      say(false);
      try {
        await work();
      } catch (e: unknown) {
        console.warn("[save]", e);
        return say(true);
      }
      then?.();
    });
}

export function useSaving(): { failed: boolean; save: Save; forget: () => void } {
  const [failed, setFailed] = useState(false);
  const save = useMemo(() => saving(setFailed), []);
  return { failed, save, forget: () => setFailed(false) };
}
