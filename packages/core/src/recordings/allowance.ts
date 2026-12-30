import { tierAtLeast } from "../licence/entitlement";
import { can } from "../licence/gates";
import type { LicenceTier } from "../licence/types";

/** Free writes out the first half hour of every recording; recording and listening have no limit on any tier. */
export const FREE_WRITTEN_MS = 30 * 60_000;

/** A recording that runs a little over is written whole: nobody should lose the goodbye. */
export const FREE_GRACE_MS = 3 * 60_000;

export const writtenLimit = (tier: LicenceTier): number | null => (tierAtLeast(tier, "pro") ? null : FREE_WRITTEN_MS);

/** How much of a recording gets written, and how much waits for Premium. */
export function allowance(tier: LicenceTier, durationMs: number): { writtenMs: number; lockedMs: number } {
  const limit = writtenLimit(tier);
  if (limit === null || durationMs <= limit + FREE_GRACE_MS) return { writtenMs: durationMs, lockedMs: 0 };
  return { writtenMs: limit, lockedMs: durationMs - limit };
}

/** Free makes this many dictations a month into documents. Dictating, the clean text and every finished document have no limit. */
export const FREE_DOCUMENTS = 20;

/** The month a dictation first became a document in, by its id: whatever else is made of the same dictation is free. */
export type DocumentsMade = Readonly<Record<string, string>>;

/** By the calendar of the phone. */
export function monthOf(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** The day the free documents start again. */
export function nextMonth(at: number): number {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
}

/** Null without a limit. */
export function documentsLeft(tier: LicenceTier, made: DocumentsMade, at: number): number | null {
  if (can(tier, "documents")) return null;
  const month = monthOf(at);
  return Math.max(0, FREE_DOCUMENTS - Object.values(made).filter((m) => m === month).length);
}
