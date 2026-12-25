import { describe, expect, it } from "vitest";
import { BUNDLED_MANIFEST, offeredOn, detectUse, looksLikeCode, looksLikeMath, rankModels, recommendModel, type CatalogModel, type DeviceProfile, type ModelRecommendation, type RecommendInput } from "../src/index";

const catalog = BUNDLED_MANIFEST.models.filter((m) => offeredOn(m, "web"));
const phone = (ramGB: number, pro = false): DeviceProfile => ({ ramGB, deviceClass: "phone", pro });
const desktop = (ramGB: number): DeviceProfile => ({ ramGB, deviceClass: "desktop", pro: true });
const input = (over: Partial<RecommendInput>): RecommendInput => ({ use: "chat", languageCode: "en", device: phone(8), installed: [], catalog, ...over });
const ids = (rows: { model: CatalogModel }[]) => rows.map((r) => r.model.id);
const isWeak = ({ reason }: ModelRecommendation) => reason.languageTier === "basic" || reason.languageTier === "none" || reason.useTier === "weak";

describe("recommendModel (spec §7.8: use + language + device)", () => {
  it("English chat on an 8 GB phone with nothing installed: Fast (the §6.3 default among the equally good)", () => {
    const r = recommendModel(input({}))!;
    expect(r.model.id).toBe("fast");
    expect(r.reason).toEqual({ use: "chat", useTier: "best", languageCode: "en", languageTier: "native", ramFit: "well", installed: false });
  });
  it("Hebrew chat on an 8 GB phone: only Sharp and Phi are basic (Fast and Instant are none after the 20.9 run), so those two lead and use orders them", () => {
    expect(ids(rankModels(input({ languageCode: "he" })))).toEqual(["sharp", "sharp-phi", "fast", "instant"]);
    expect(isWeak(recommendModel(input({ languageCode: "he" }))!)).toBe(true);
  });
  it("code on an 8 GB phone: Phi first, Sharp second; math the same", () => {
    expect(ids(rankModels(input({ use: "code" }))).slice(0, 2)).toEqual(["sharp-phi", "sharp"]);
    expect(recommendModel(input({ use: "math" }))!.model.id).toBe("sharp-phi");
  });
  it("code in Hebrew: Hebrew is basic on Sharp and Phi alike, so the use decides: Phi", () => {
    expect(recommendModel(input({ use: "code", languageCode: "he" }))!.model.id).toBe("sharp-phi");
    /* §7.8 ranks language above use; Fast and Sharp are both `good` at Arabic since the 24.9 downgrade, so the use breaks the tie. */
    expect(ids(rankModels(input({ languageCode: "ar" })))).toEqual(["fast", "sharp", "instant", "sharp-phi"]);
    expect(recommendModel(input({ use: "code", languageCode: "ar" }))!.model.id).toBe("sharp");
  });
  it("a 4 GB phone only ever hears about Instant, whatever the use or language", () => {
    expect(ids(rankModels(input({ device: phone(4), languageCode: "he", use: "code" })))).toEqual(["instant"]);
  });
  it("the reason carries a weak top pick: code in Hebrew on a 4 GB phone is Instant, and Instant is not good at it", () => {
    const top = recommendModel(input({ device: phone(4), languageCode: "he", use: "code" }))!;
    expect(top.model.id).toBe("instant");
    expect(isWeak(top)).toBe(true);
    expect(isWeak(recommendModel(input({ device: phone(4), languageCode: "en", use: "chat" }))!)).toBe(false);
    expect(isWeak(recommendModel(input({ device: phone(8), languageCode: "ar", use: "writing" }))!)).toBe(false);
    expect(isWeak(recommendModel(input({ device: phone(8), languageCode: "he", use: "code" }))!)).toBe(true);
    /* Weak on one dimension only is still weak: Hebrew is basic on Fast even though chat is best. */
    expect(isWeak(recommendModel(input({ device: phone(4), languageCode: "he", use: "chat" }))!)).toBe(true);
    expect(isWeak(recommendModel(input({ device: phone(4), languageCode: null, use: "code" }))!)).toBe(true);
  });
  it("an unknown language does not rank: use decides", () => {
    expect(recommendModel(input({ languageCode: null, use: "translate" }))!.model.id).toBe("sharp");
    expect(recommendModel(input({ languageCode: "tr", use: "chat" }))!.model.id).toBe("fast");
  });
  it("a language the fit map never rated is unknown, so the reason claims nothing about it", () => {
    for (const code of ["id", "tr", "pl", "hi", "vi"]) {
      const top = recommendModel(input({ languageCode: code }))!;
      expect(top.reason.languageTier, code).toBeNull();
      expect(isWeak(top), code).toBe(false);
      /* Unrated ties every model on language, so the ranking is the one an unknown language already produced. */
      expect(ids(rankModels(input({ languageCode: code }))), code).toEqual(ids(rankModels(input({ languageCode: null }))));
    }
  });
  it("a script subtag reads the script-tagged tier, then the plain language", () => {
    expect(recommendModel(input({ languageCode: "zh-Hant" }))!.reason.languageTier).toBe("native");
    expect(recommendModel(input({ languageCode: "zh-Hans", device: phone(4) }))!.reason.languageTier).toBe("good");
    expect(recommendModel(input({ languageCode: "zh-Hans" }))!.model.id).toBe("fast");
  });
  it("an installed model wins a tie over one still to download", () => {
    expect(recommendModel(input({ installed: ["sharp"] }))!.model.id).toBe("sharp");
    expect(recommendModel(input({ installed: ["sharp"] }))!.reason.installed).toBe(true);
  });
  it("on a 6 GB phone a model that runs slowly loses the tie to one that runs well, but not the use", () => {
    expect(recommendModel(input({ device: phone(6) }))!.model.id).toBe("fast");
    const code = recommendModel(input({ device: phone(6), use: "code" }))!;
    expect(code.model.id).toBe("sharp-phi");
    expect(code.reason.ramFit).toBe("slowly");
  });
  it("desktop 16 GB English chat: Sharp (§6.3 default tier is Power, Sharp is the closest in the catalog)", () => {
    expect(recommendModel(input({ device: desktop(16) }))!.model.id).toBe("sharp");
  });
  it("an entry above the engine version or without a fit block is never recommended", () => {
    const future = catalog.map((m) => (m.id === "sharp" ? { ...m, minEngine: 99 } : m));
    expect(recommendModel(input({ catalog: future, languageCode: "ar" }))!.model.id).toBe("fast");
    const stripped = catalog.map((m) => (m.id === "sharp" ? { ...m, fit: undefined } : m));
    expect(ids(rankModels(input({ catalog: stripped })))).not.toContain("sharp");
    expect(recommendModel(input({ catalog: [] }))).toBeNull();
  });
});

describe("detectUse", () => {
  it("documents beat everything, then a quick action", () => {
    expect(detectUse({ text: "```js\nlet x\n```", hasDocuments: true })).toBe("documents");
    expect(detectUse({ text: "fix this", quickAction: "fixGrammar" })).toBe("writing");
    expect(detectUse({ text: "x", quickAction: "shorten" })).toBe("writing");
    expect(detectUse({ text: "x", quickAction: "translate" })).toBe("translate");
  });
  it("code and math are read from the text", () => {
    expect(looksLikeCode("```python\nprint(1)\n```")).toBe(true);
    expect(looksLikeCode("why does this throw an exception? const a = fetch(url); a.then(r => r.json())")).toBe(true);
    expect(looksLikeCode("I had coffee with my function-loving friend")).toBe(false);
    expect(looksLikeMath("solve 3x + 2 = 11")).toBe(true);
    expect(looksLikeMath("what is 12 * 7 + 3")).toBe(true);
    expect(looksLikeMath("I moved on 12 March")).toBe(false);
    expect(detectUse({ text: "def f(x):\n  return x;" })).toBe("code");
    expect(detectUse({ text: "prove the theorem" })).toBe("math");
  });
  it("dictation, then chat", () => {
    expect(detectUse({ text: "hello", dictated: true })).toBe("voice");
    expect(detectUse({ text: "hello" })).toBe("chat");
  });
});
