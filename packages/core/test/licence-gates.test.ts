import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FEATURES, FREE_COMPARISONS, PAYWALL_BULLETS, comparisonsLeft, paywallBullets } from "../src/licence";

const en = JSON.parse(readFileSync(join(__dirname, "../../i18n/locales/en.json"), "utf8")) as Record<string, string>;

describe("what the paywall lists", () => {
  it("every row says what Free gives and what Premium gives", () => {
    for (const f of Object.values(PAYWALL_BULLETS).flat()) for (const cell of ["", ".free", ".pro"]) expect(en[`paywall.row.${f}${cell}`], f + cell).toBeTruthy();
  });
  it("every gate is on exactly one list, so nothing is locked without being said; files are said in the documents row", () => {
    expect([...Object.values(PAYWALL_BULLETS).flat(), "exportFiles"].sort()).toEqual(Object.keys(FEATURES).sort());
    expect(en["paywall.row.documents.pro"]).toContain("Word");
  });
  it("in the order of the design", () => {
    expect(PAYWALL_BULLETS.phone).toEqual(["askEverything", "fullRecordings", "documents", "compare"]);
  });
  it("the tap that opened it is answered first, and nothing else moves", () => {
    for (const reason of PAYWALL_BULLETS.phone) {
      const rest = PAYWALL_BULLETS.phone.filter((f) => f !== reason);
      expect(paywallBullets("phone", reason)).toEqual([reason, ...rest]);
    }
    expect(paywallBullets("phone")).toEqual(PAYWALL_BULLETS.phone);
    expect(paywallBullets("phone", "model")).toEqual(PAYWALL_BULLETS.phone);
    expect(paywallBullets("phone", "exportFiles")[0]).toBe("documents");
  });
  it("a phone that cannot write is not sold what the writer makes", () => {
    expect(paywallBullets("phone", null, false)).toEqual(["fullRecordings", "compare"]);
    expect(paywallBullets("phone", "compare", false)).toEqual(["compare", "fullRecordings"]);
    expect(paywallBullets("computer", "model", false)).toEqual(PAYWALL_BULLETS.computer);
  });
  /* paywall.row.compare.free promises exactly this. */
  it("Free compares two versions once per install, Premium without a limit", () => {
    expect(FREE_COMPARISONS).toBe(1);
    expect([0, 1, 2].map((made) => comparisonsLeft("free", made))).toEqual([1, 0, 0]);
    expect(comparisonsLeft("pro", 5)).toBeNull();
  });
  it("Pro is the only tier a gate names", () => {
    expect(new Set(Object.values(FEATURES))).toEqual(new Set(["pro"]));
  });
  it("nothing on README's \"intentionally not built for 1.0\" list is a gate key", () => {
    for (const cut of ["encryptedBackup", "deviceTransfer", "keyboardExtension", "lanConnection", "advancedControls", "gpuTuning", "speculativeDecoding", "multiModel", "compareModels", "localServer", "personaWidgets"]) expect(cut in FEATURES, cut).toBe(false);
  });
});
