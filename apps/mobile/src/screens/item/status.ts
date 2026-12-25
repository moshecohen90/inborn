import { allowance, isPaper, isThick, PAGE_MS, type LicenceTier, type Recording } from "@inborn/core";
import type { RecordingsState, Written } from "../../recordings/service";
import type { WriterView } from "../../recordings/useWriter";

export type ItemStatus =
  | { kind: "transcribing"; percent: number }
  /** Its turn has not come yet. */
  | { kind: "waiting" }
  /** It failed, or the phone stopped it; what was written so far is kept. */
  | { kind: "held" }
  | { kind: "silent" }
  | { kind: "writing"; percent: number; slow: boolean }
  /** The text is whole and the notes start on their own. */
  | { kind: "next" }
  /** A paper too thick to be written up unasked. */
  | { kind: "thick"; pages: number }
  /** The text is whole and the file that writes notes is not on the phone. */
  | { kind: "writer"; view: Exclude<WriterView, { kind: "ready" }> };

/** The one thing worth saying about an item that is not finished; null when there is nothing left to wait for. */
export function statusOf(row: Recording, written: Written | null, state: Pick<RecordingsState, "work" | "held" | "asked">, tier: LicenceTier, writer: WriterView): ItemStatus | null {
  if (row.stage === "recording") return null;
  const { work } = state;
  const held = state.held.has(row.id);
  if (work?.id === row.id) {
    const percent = Math.min(99, Math.floor(work.share * 100));
    return work.step === "notes" ? { kind: "writing", percent, slow: !!work.slow } : { kind: "transcribing", percent };
  }
  if (row.audio && (row.stage === "transcribing" || row.transcribedMs < allowance(tier, row.durationMs).writtenMs)) return { kind: held ? "held" : "waiting" };
  if (!written) return null;
  if (!written.lines.length) return { kind: "silent" };
  if (row.notesMs !== null && row.notesMs >= row.transcribedMs) return null;
  if (writer.kind === "ready" && isThick(row) && !state.asked.has(row.id)) return { kind: "thick", pages: Math.round(row.durationMs / PAGE_MS) };
  if (writer.kind === "ready") return { kind: held ? "held" : "next" };
  /* A phone that cannot write new notes keeps the ones it has. */
  return writer.kind === "none" && written.notes ? null : { kind: "writer", view: writer };
}

/** Minutes of a recording that stay sound only until Premium. */
export function lockedMinutes(row: Recording, tier: LicenceTier): number {
  if (isPaper(row) || row.stage === "recording") return 0;
  return Math.round(allowance(tier, row.durationMs).lockedMs / 60_000);
}
