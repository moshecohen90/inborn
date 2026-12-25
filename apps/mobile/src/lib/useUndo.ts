import { useCallback, useEffect, useRef, useState } from "react";

const UNDO_MS = 5_000;

/**
 * A delete that can be taken back for five seconds: the caller hides `pendingId` right away and the real delete runs
 * when the time is up, when another one starts, or when the screen goes away.
 */
export function useUndo(commit: (id: string) => Promise<void> | void): { pendingId: string | null; request(id: string): void; undo(): void } {
  const [pendingId, setPendingId] = useState<string | null>(null);
  const pending = useRef<{ id: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const run = useRef(commit);
  run.current = commit;
  const settle = useCallback(async () => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    await run.current(p.id);
    setPendingId((id) => (id === p.id ? null : id));
  }, []);
  useEffect(() => () => void settle(), [settle]);
  const request = useCallback(
    (id: string) => {
      void settle();
      pending.current = { id, timer: setTimeout(() => void settle(), UNDO_MS) };
      setPendingId(id);
    },
    [settle],
  );
  const undo = useCallback(() => {
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = null;
    setPendingId(null);
  }, []);
  return { pendingId, request, undo };
}
