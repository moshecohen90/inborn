import { FEATURE_LIST, UNBUILT_FEATURES, can, limits, type Feature } from "./gates";
import type { LicenceTier } from "./types";

/**
 * The §12.3 value moments: the exact taps where a Free user meets Pro. Each answers "does this tap open the
 * paywall instead of doing the thing?" so every screen asks the same question the same way.
 */
export type ValueMoment =
  /** Adding one more document to the library (`existing` = documents already there); Free has 1. */
  | { kind: "document"; existing: number }
  /** Installing a catalog model flagged `proOnly` (Sharp). */
  | { kind: "model"; proOnly: boolean }
  /** Any feature from the §7.5–§7.9 table. */
  | { kind: "feature"; feature: Feature };

export function paywallFor(tier: LicenceTier, moment: ValueMoment): boolean {
  switch (moment.kind) {
    case "document":
      return !can(tier, "documents") && moment.existing >= limits(tier).filesPerChat;
    case "model":
      return moment.proOnly && !can(tier, "proModels");
    case "feature":
      return !can(tier, moment.feature);
  }
}

/**
 * Why the paywall opened. The same id keys the one-line "why" the screen shows (`paywall.why.<reason>`), so the tap
 * that was refused and the sentence the person reads can never drift apart.
 */
export type PaywallReason = ValueMoment["kind"] | Feature | "photos";

/**
 * A feature that is the same refusal as a moment shipped the same sentence under a second key in every locale.
 * The moment id wins, so there is one string to write and one to translate (round 47).
 */
const FEATURE_ALIAS: Partial<Record<Feature, PaywallReason>> = { proModels: "model" };

export function reasonOf(moment: ValueMoment): PaywallReason {
  return moment.kind === "feature" ? FEATURE_ALIAS[moment.feature] ?? moment.feature : moment.kind;
}

/**
 * Every reason a screen can open the paywall with. The one that is not a `ValueMoment` is the Free photos-per-message
 * cap, which is a `limits()` row rather than a gate.
 */
export const PAYWALL_REASONS: readonly PaywallReason[] = ["document", "model", "photos", ...FEATURE_LIST.filter((f) => !UNBUILT_FEATURES.includes(f) && !(f in FEATURE_ALIAS))];
