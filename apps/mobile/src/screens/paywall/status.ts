import type { LicenceState } from "@inborn/core";

export type PaywallStatus = "bought" | "buyFailed" | "restoring" | "restored" | "restoreFailed" | "pending" | "codeFailed";

/** What the last tap on the paywall came to. A payment still waiting at the store stands behind the answer to a later tap. */
export function paywallStatus({ purchase, restore, code }: Pick<LicenceState, "purchase" | "restore" | "code">): PaywallStatus | null {
  if (purchase.kind === "done") return "bought";
  if (purchase.kind === "failed") return "buyFailed";
  if (restore.kind === "running") return "restoring";
  if (restore.kind === "done") return "restored";
  if (restore.kind === "failed") return "restoreFailed";
  if (code.kind === "failed") return "codeFailed";
  return purchase.kind === "pending" ? "pending" : null;
}
