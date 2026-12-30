import { useCallback, useEffect, useState } from "react";
import type { Recording } from "@inborn/core";
import { useRecordings } from "./current";
import type { RecordingsService, RecordingsState, Written } from "./service";

export interface OpenItem {
  service: RecordingsService | null;
  state: RecordingsState | null;
  row: Recording | null;
  /** Null until the first read is back. */
  written: Written | null;
  /** The last read did not work. */
  failed: boolean;
  retry(): void;
}

/** One item with everything written about it, read again whenever its row, the worker or an edit moved on. */
export function useItem(id: string): OpenItem {
  const { service, state } = useRecordings();
  const row = state?.recordings.find((r) => r.id === id) ?? null;
  const work = state?.work?.id === id ? state.work : null;
  const [written, setWritten] = useState<Written | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    void service?.show(id);
  }, [service, id]);
  useEffect(() => {
    if (!service) return;
    let alive = true;
    service.read(id).then(
      (w) => {
        if (!alive) return;
        setWritten(w);
        setFailed(false);
      },
      (e: unknown) => {
        console.warn("[recordings] read", e);
        if (alive) setFailed(true);
      },
    );
    return () => {
      alive = false;
    };
  }, [service, id, row?.stage, row?.transcribedMs, row?.notesMs, row?.durationMs, row?.formDue, row?.forms.join(), work?.step, work?.form, work?.share, state?.revision, tries]);
  const retry = useCallback(() => setTries((n) => n + 1), []);
  return { service, state, row, written, failed, retry };
}
