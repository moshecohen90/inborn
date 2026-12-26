import { useEffect, useMemo, useRef, useState } from "react";
import { NOTHING, undoable, type Undoable } from "./undoable";

export function useUndo(remove: (id: string) => Promise<void> | void): Undoable & { request(id: string): void; undo(): void } {
  const [state, setState] = useState(NOTHING);
  const run = useRef(remove);
  run.current = remove;
  const { request, undo, commit } = useMemo(() => undoable((id) => run.current(id), setState), []);
  useEffect(() => commit, [commit]);
  return { ...state, request, undo };
}
