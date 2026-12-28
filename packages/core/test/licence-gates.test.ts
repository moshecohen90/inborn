import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FEATURES, PAYWALL_BULLETS, paywallBullets } from "../src/licence";

const en = JSON.parse(readFileSync(join(__dirname, "../../i18n/locales/en.json"), "utf8")) as Record<string, string>;

describe("what the paywall lists", () => {
  it("every line says what Premium does and what Free already does", () => {
    for (const f of Object.values(PAYWALL_BULLETS).flat()) {
      expect(en[`paywall.pro.${f}`], f).toBeTruthy();
      expect(en[`paywall.pro.${f}.sub`], f).toContain("Free");
    }
  });
  it("every gate is on exactly one list, so nothing is locked without being said", () => {
    expect(Object.values(PAYWALL_BULLETS).flat().sort()).toEqual(Object.keys(FEATURES).sort());
  });
  it("the tap that opened it is answered first, and nothing else moves", () => {
    for (const reason of PAYWALL_BULLETS.phone) {
      const rest = PAYWALL_BULLETS.phone.filter((f) => f !== reason);
      expect(paywallBullets("phone", reason)).toEqual([reason, ...rest]);
    }
    expect(paywallBullets("phone")).toEqual(PAYWALL_BULLETS.phone);
    expect(paywallBullets("phone", "model")).toEqual(PAYWALL_BULLETS.phone);
  });
  it("a phone that cannot write is not sold what the writer makes", () => {
    expect(paywallBullets("phone", null, false)).toEqual(["exportFiles", "fullRecordings"]);
    expect(paywallBullets("phone", "fullRecordings", false)).toEqual(["fullRecordings", "exportFiles"]);
    expect(paywallBullets("computer", "model", false)).toEqual(PAYWALL_BULLETS.computer);
  });
  it("Pro is the only tier a gate names", () => {
    expect(new Set(Object.values(FEATURES))).toEqual(new Set(["pro"]));
  });
  it("nothing on README's \"intentionally not built for 1.0\" list is a gate key", () => {
    for (const cut of ["encryptedBackup", "deviceTransfer", "keyboardExtension", "lanConnection", "advancedControls", "gpuTuning", "speculativeDecoding", "multiModel", "compareModels", "localServer", "personaWidgets"]) expect(cut in FEATURES, cut).toBe(false);
  });
});
