import { useSyncExternalStore } from "react";
import type { RecordingsService, RecordingsState } from "./service";

let current: RecordingsService | null = null;
const listeners = new Set<() => void>();

export function setRecordings(service: RecordingsService | null): void {
  current = service;
  for (const l of [...listeners]) l();
}

/** Null on the web and the desktop, and on a phone whose encrypted storage could not be opened. */
export const getRecordings = (): RecordingsService | null => current;

const subscribeCurrent = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const nothing = () => () => undefined;
const none = () => null;

export function useRecordings(): { service: RecordingsService | null; state: RecordingsState | null } {
  const service = useSyncExternalStore(subscribeCurrent, getRecordings, getRecordings);
  const state = useSyncExternalStore(service?.subscribe ?? nothing, service?.getState ?? none, service?.getState ?? none);
  return { service, state };
}
