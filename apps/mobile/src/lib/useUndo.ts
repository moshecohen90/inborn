import { useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { NOTHING, undoable, type Undoable } from "./undoable";

export function useUndo(remove: (id: string) => Promise<void> | void): Undoable & { request(id: string): void; undo(): void } {
  const [state, setState] = useState(NOTHING);
  const run = useRef(remove);
  run.current = remove;
  const { request, undo, commit } = useMemo(() => undoable((id) => run.current(id), setState), []);
  useEffect(() => commit, [commit]);
  /* Android stops timers in the background and may end the app there: what was deleted would be back. */
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background") commit();
    });
    return () => sub.remove();
  }, [commit]);
  return { ...state, request, undo };
}
