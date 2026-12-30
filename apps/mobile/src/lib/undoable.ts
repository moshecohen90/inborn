const UNDO_MS = 5_000;

export interface Undoable {
  /** Deleted a moment ago and can still come back. */
  pending: string | null;
  /** Being removed right now: out of the list already and past undoing. */
  leaving: readonly string[];
  /** The last removal did not work and its row is back. */
  failed: boolean;
}

export const NOTHING: Undoable = { pending: null, leaving: [], failed: false };

/** Deletes that can be taken back for five seconds. The real one runs when the time is up, when another one starts, or when the screen goes away. */
export function undoable(remove: (id: string) => Promise<void> | void, say: (state: Undoable) => void): { request(id: string): void; undo(): void; commit(): void } {
  let state = NOTHING;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const set = (next: Partial<Undoable>) => say((state = { ...state, ...next }));
  const after = (then: () => void) => {
    clearTimeout(timer);
    timer = setTimeout(then, UNDO_MS);
  };
  const commit = async () => {
    const id = state.pending;
    if (id === null) return;
    clearTimeout(timer);
    set({ pending: null, leaving: [...state.leaving, id] });
    let failed = false;
    try {
      await remove(id);
    } catch (e: unknown) {
      console.warn("[undo] remove", e);
      failed = true;
    }
    set({ leaving: state.leaving.filter((x) => x !== id), ...(failed && { failed }) });
    if (state.failed && state.pending === null) after(() => set({ failed: false }));
  };
  return {
    commit: () => void commit(),
    request: (id) => {
      void commit();
      set({ pending: id, failed: false });
      after(() => void commit());
    },
    undo: () => {
      if (state.pending === null) return;
      clearTimeout(timer);
      set({ pending: null });
    },
  };
}
