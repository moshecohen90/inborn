import { allowance, isDictated, isPaper, isUntold, notesOnRequest, PAGE_MS, type FormId, type LicenceTier, type Recording } from "@inborn/core";
import type { RecordingsState, Written } from "../../recordings/service";
import type { WriterView } from "../../recordings/useWriter";

export type ItemStatus =
  | { kind: "transcribing"; percent: number }
  /** Its sound is being read to write it out again. */
  | { kind: "rereading" }
  /** Its turn has not come yet. */
  | { kind: "waiting" }
  /** It failed, or the phone stopped it; what was written so far is kept. */
  | { kind: "held" }
  /** The user stopped it. */
  | { kind: "stopped" }
  | { kind: "silent" }
  | { kind: "writing"; percent: number; slow: boolean }
  | { kind: "form"; form: FormId; percent: number; slow: boolean }
  /** The form was asked for and its turn has not come yet. */
  | { kind: "formNext"; form: FormId }
  /** The text is whole and the notes start on their own. */
  | { kind: "next" }
  /** A paper too thick to be written up unasked. */
  | { kind: "thick"; pages: number }
  /** This phone writes for longer than people talk, so it starts when they say so. */
  | { kind: "slow" }
  /** The text is whole and the file that writes is not on the phone; `form` = what was asked for. */
  | { kind: "writer"; view: Exclude<WriterView, { kind: "ready" }>; form?: FormId };

/** The one thing worth saying about an item that is not finished; null when there is nothing left to wait for. */
export function statusOf(row: Recording, written: Written | null, state: Pick<RecordingsState, "work" | "held" | "asked" | "stopped" | "again">, tier: LicenceTier, writer: WriterView): ItemStatus | null {
  /* Its file could not be read after the app was closed mid-recording. */
  if (row.stage === "recording") return state.held.has(row.id) ? { kind: "held" } : null;
  if (state.again?.id === row.id && !state.again.failed) return { kind: "rereading" };
  const { work } = state;
  const idle = state.stopped.has(row.id) ? "stopped" : state.held.has(row.id) ? "held" : null;
  if (work?.id === row.id) {
    const percent = Math.min(99, Math.floor(work.share * 100));
    if (work.step === "form" && work.form) return { kind: "form", form: work.form, percent, slow: !!work.slow };
    return work.step === "notes" ? { kind: "writing", percent, slow: !!work.slow } : { kind: "transcribing", percent };
  }
  if (row.audio && (row.stage === "transcribing" || row.transcribedMs < allowance(tier, row.durationMs).writtenMs)) return { kind: idle ?? "waiting" };
  if (!written) return null;
  if (!written.lines.length) return { kind: "silent" };
  /* A dictation can be read as soon as it was heard: nothing to wait for but a form. What an opened sound becomes is still to be told. */
  if (isDictated(row)) return row.formDue ? formStatus(row.formDue, writer, idle) : null;
  if (isUntold(row) || (row.notesMs !== null && row.notesMs >= row.transcribedMs)) return null;
  if (writer.kind === "ready" && !state.asked.has(row.id)) {
    if (notesOnRequest(row)) return { kind: "thick", pages: Math.round(row.durationMs / PAGE_MS) };
    if (writer.slow) return { kind: "slow" };
  }
  if (writer.kind === "ready") return { kind: idle ?? "next" };
  /* A phone that cannot write new notes keeps the ones it has. */
  return writer.kind === "none" && written.notes ? null : { kind: "writer", view: writer };
}

function formStatus(form: FormId, writer: WriterView, idle: "held" | "stopped" | null): ItemStatus {
  if (writer.kind !== "ready") return { kind: "writer", view: writer, form };
  return idle ? { kind: idle } : { kind: "formNext", form };
}

/** Minutes of a recording that stay sound only until Premium. */
export function lockedMinutes(row: Recording, tier: LicenceTier): number {
  if (isPaper(row) || row.stage === "recording") return 0;
  /* What was written while Premium was there stays, and is no longer "the rest". */
  const unwritten = Math.max(0, row.durationMs - row.transcribedMs);
  return Math.round(Math.min(allowance(tier, row.durationMs).lockedMs, unwritten) / 60_000);
}
