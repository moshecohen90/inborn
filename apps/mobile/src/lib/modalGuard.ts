import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Platform } from "react-native";

export interface ModalGuard {
  /** The app is locked: a modal is its own native window, above the lock, so none may be up. */
  held: boolean;
  /** What a modal draws over itself while the app is out of sight or being recorded. */
  cover: ReactNode;
}

/** The lock's own sheets stand outside the provider, so they are never held. */
export const ModalGuardContext = createContext<ModalGuard>({ held: false, cover: null });
export const useModalGuard = (): ModalGuard => useContext(ModalGuardContext);

/* iOS drops a modal presented while the lock's passcode sheet is still leaving, so the held ones come back after it. */
const RELEASE_MS = 600;

export function useModalsHeld(locked: boolean): boolean {
  const [held, setHeld] = useState(locked);
  useEffect(() => {
    if (locked || Platform.OS === "web") return setHeld(locked);
    const timer = setTimeout(() => setHeld(false), RELEASE_MS);
    return () => clearTimeout(timer);
  }, [locked]);
  return locked || held;
}

/** What was typed in a sheet and not saved yet, by the text it started from: a sheet that is held or swiped away unmounts its fields. */
export const SheetDrafts = createContext<Map<string, string> | null>(null);
