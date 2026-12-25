import { describe, expect, it } from "vitest";
import { initI18n, shippedLocale } from "../src";

/* expo-localization hands over full tags, so matching file names alone left every phone but pt-BR and plain "en" in English. */
describe("the language a phone starts in", () => {
  it.each([
    ["de-DE", "de"],
    ["es-MX", "es"],
    ["fr-CA", "fr"],
    ["ja-JP", "ja"],
    ["ko-KR", "ko"],
    ["pt-BR", "pt-BR"],
    ["pt-PT", "pt-BR"],
    ["en-GB", "en"],
    ["zh-Hant-TW", "zh-Hant"],
    ["zh-HK", "zh-Hant"],
    ["zh_TW", "zh-Hant"],
  ])("%s opens in %s", (tag, locale) => {
    expect(shippedLocale(tag)).toBe(locale);
  });
  it.each(["zh-Hans-CN", "zh-Hans-HK", "zh-CN", "it-IT", "xx", ""])("%s has no file of ours", (tag) => {
    expect(shippedLocale(tag)).toBeUndefined();
  });
  it("takes the first device language we have", async () => {
    expect((await initI18n("it-IT", ["it-IT", "de-AT", "fr-FR"])).language).toBe("de");
    expect((await initI18n("it-IT", ["it-IT"])).language).toBe("en");
  });
});
