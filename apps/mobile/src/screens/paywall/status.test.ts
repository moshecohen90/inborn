import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { paywallStatus } from "./status";

const idle = { kind: "idle" } as const;
const productId = "inborn_pro" as never;

it("a restore after a payment that is still pending says what the restore came to", () => {
  const purchase = { kind: "pending", productId } as const;
  expect(paywallStatus({ purchase, restore: idle, code: idle })).toBe("pending");
  expect(paywallStatus({ purchase, restore: { kind: "running" }, code: idle })).toBe("restoring");
  expect(paywallStatus({ purchase, restore: { kind: "done", found: 0 }, code: idle })).toBe("restored");
  expect(paywallStatus({ purchase, restore: { kind: "failed", code: "x" }, code: idle })).toBe("restoreFailed");
});

it("nothing is said while nothing happened", () => {
  expect(paywallStatus({ purchase: idle, restore: idle, code: idle })).toBeNull();
});

it("every tap that starts something first takes the last answer away", () => {
  const screen = readFileSync(join(__dirname, "PaywallScreen.tsx"), "utf8");
  for (const act of ["buy(offer.productId)", "restore()", "redeemStoreCode()"]) expect(screen).toContain(`{fresh(() => manager.${act})}`);
});
