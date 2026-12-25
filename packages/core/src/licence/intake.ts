import { paywallFor } from "./moments";
import type { LicenceTier } from "./types";

export type IntakeVerdict = { kind: "ok" } | { kind: "paywall"; moment: "document" };

/**
 * The one answer for every file that enters the library, whatever door it came through: the attach sheet's picker, the
 * library screen, or a share-in from another app. Every format is free; only the number of files is limited.
 */
export function fileIntake(tier: LicenceTier, attachedCount: number): IntakeVerdict {
  return paywallFor(tier, { kind: "document", existing: attachedCount }) ? { kind: "paywall", moment: "document" } : { kind: "ok" };
}
