import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PAYWALL_REASONS, paywallFor, reasonOf, type Feature } from "../src/licence";

const en = JSON.parse(readFileSync(join(__dirname, "../../i18n/locales/en.json"), "utf8")) as Record<string, string>;

describe("why the paywall opened", () => {
  it("a feature moment carries its own feature as the reason", () => {
    expect(reasonOf({ kind: "feature", feature: "fullRecordings" })).toBe("fullRecordings");
    expect(reasonOf({ kind: "model", proOnly: true })).toBe("model");
  });
  /* F201: two features are the same refusal as a moment; they shipped the same sentence twice in every locale. */
  it("a feature that is the same refusal as a moment answers with the moment's reason", () => {
    expect(reasonOf({ kind: "feature", feature: "proModels" })).toBe("model");
    expect(PAYWALL_REASONS).not.toContain("proModels");
  });
  it("no two reasons ship the same sentence, so there is nothing to drift", () => {
    const byText = new Map<string, string[]>();
    for (const r of PAYWALL_REASONS) {
      const text = (en as Record<string, string>)[`paywall.why.${r}`]!;
      byText.set(text, [...(byText.get(text) ?? []), r]);
    }
    expect([...byText.values()].filter((rs) => rs.length > 1)).toEqual([]);
  });
  it("every reason a screen can raise has a one-line why in en.json", () => {
    expect(PAYWALL_REASONS.filter((r) => !(`paywall.why.${r}` in en))).toEqual([]);
  });
  it("every reason is one a Free user can actually meet", () => {
    for (const r of PAYWALL_REASONS) {
      if (r === "model") expect(paywallFor("free", { kind: "model", proOnly: true })).toBe(true);
      else expect(paywallFor("free", { kind: "feature", feature: r as Feature }), r).toBe(true);
    }
  });
});
