import { tierAtLeast } from "./entitlement";
import type { LicenceTier } from "./types";

/**
 * Everything Premium adds. Never gated: privacy, security, proof, recording and dictating without a limit, documents,
 * chat, accessibility, languages, reporting.
 */
export const FEATURES = {
  /** Everything after the free half hour of a recording, written out (recordings/allowance.ts). */
  fullRecordings: "pro",
  /** One question to all recordings and papers at once; asking a single one is free. */
  askEverything: "pro",
  /** Word, web page and subtitle files of an item; sharing its text is free. */
  exportFiles: "pro",
  /** Catalog entries flagged `proOnly`; only a computer runs them. */
  proModels: "pro",
} as const satisfies Record<string, Exclude<LicenceTier, "free">>;

export type Feature = keyof typeof FEATURES;
export const FEATURE_LIST = Object.keys(FEATURES) as Feature[];

/** The one question every screen asks. */
export const can = (tier: LicenceTier, feature: Feature): boolean => tierAtLeast(tier, FEATURES[feature]);

export type PaywallPlace = "phone" | "computer";

/**
 * What the paywall lists, in order: only what works on the device it is read on. Each has two strings,
 * `paywall.pro.<feature>` (what Premium does) and `paywall.pro.<feature>.sub` (what Free already does).
 */
export const PAYWALL_BULLETS: Record<PaywallPlace, readonly Feature[]> = {
  phone: ["fullRecordings", "askEverything", "exportFiles"],
  computer: ["proModels"],
};
