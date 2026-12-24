import { tierAtLeast } from "../licence/entitlement";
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
