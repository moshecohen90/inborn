import { useSyncExternalStore } from "react";

/** Delete everything left something behind. Said in the strip, because the app starts over right after and the sheet that asked is gone. */
let left = false;
const listeners = new Set<() => void>();

const tell = (next: boolean): void => {
  left = next;
  for (const l of listeners) l();
};

const subscribe = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const wipeLeft = (): boolean => left;
export const reportWipeLeft = (): void => tell(true);
export const dismissWipeLeft = (): void => tell(false);
export const useWipeLeft = (): boolean => useSyncExternalStore(subscribe, wipeLeft, wipeLeft);
