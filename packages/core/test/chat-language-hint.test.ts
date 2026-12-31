import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BUNDLED_MANIFEST } from "../src/catalog";
import { answerLanguage, betterModelForLanguage, languageCodeOf, languageHint, scriptOf, LANGUAGE_NAME_BY_CODE } from "../src/chat/language";

const instant = { id: "instant", goodLanguages: ["en", "zh", "es"], installed: true };
const fast = { id: "fast", goodLanguages: ["en", "zh", "es", "ar", "ru"], installed: false };
const sharp = { id: "sharp", goodLanguages: ["en", "he", "ar", "ru"], installed: false };
const phi = { id: "sharp-phi", goodLanguages: ["en"], installed: true };
const all = [instant, fast, sharp, phi];
const hebrew = "כתוב פסקה על הים התיכון";

describe("languageCodeOf", () => {
  it("maps scripts to the catalog's codes and Latin to null", () => {
    expect(languageCodeOf(hebrew)).toBe("he");
    expect(languageCodeOf("Привет")).toBe("ru");
    expect(languageCodeOf("hello there")).toBeNull();
  });
});

describe("languageHint (wrong-language answers)", () => {
  it("names every launch language, Latin-script ones included, from short questions", () => {
    expect(languageHint("¿Quién ganó ayer el partido del Real Madrid?")).toBe("The user writes in Spanish. Answer in Spanish.");
    expect(languageHint("Quem ganhou o jogo do Flamengo ontem?")).toBe("The user writes in Portuguese. Answer in Portuguese.");
    expect(languageHint("Qui a gagné le match du PSG hier soir ?")).toBe("The user writes in French. Answer in French.");
    expect(languageHint("Wie heißt die Hauptstadt von Kanada?")).toBe("The user writes in German. Answer in German.");
    expect(languageHint("¿Cuándo es la reunión?")).toBe("The user writes in Spanish. Answer in Spanish.");
  });
  it("says which Chinese script, so a Traditional question is not answered in Simplified", () => {
    expect(languageHint("昨天中信兄弟的比賽誰贏了？")).toBe("The user writes in Traditional Chinese. Answer in Traditional Chinese.");
    expect(languageHint("昨天的比赛谁赢了？")).toBe("The user writes in Simplified Chinese. Answer in Simplified Chinese.");
    expect(languageHint("山川日月星辰")).toBe("The user writes in Chinese. Answer in Chinese.");
  });
  it("a kanji-heavy Japanese question is Japanese, not Chinese", () => {
    expect(scriptOf("日本で一番高い山は何ですか？")).toBe("japanese");
    expect(languageCodeOf("日本で一番高い山は何ですか？")).toBe("ja");
    expect(languageHint("日本で一番高い山は何ですか？")).toBe("The user writes in Japanese. Answer in Japanese.");
  });
  it("stays empty for English and for text too short to tell", () => {
    expect(languageHint("Who won yesterday's Champions League match?")).toBe("");
    expect(languageHint("Berlin Paris Madrid")).toBe("");
  });
});

describe("the language of an answer when the question alone does not tell", () => {
  it("is the question's own whenever it tells, whatever the phone or the talk before it says", () => {
    expect(answerLanguage(["¿Cuánto debo pagar?", "What is this letter about?"], "pt-BR")).toBe("es");
    expect(answerLanguage(["How much do I owe?"], "de")).toBe("en");
    expect(answerLanguage(["昨天的比赛谁赢了？"], "zh-Hant")).toBe("zh-Hans");
  });
  it("is the last question's that tells, then the phone's", () => {
    expect(answerLanguage(["2027?", "Wann muss ich zahlen?"], "en")).toBe("de");
    expect(answerLanguage(["Total?", "ok"], "pt-BR")).toBe("pt-BR");
    expect(answerLanguage(["IBAN", undefined], "ja")).toBe("ja");
    expect(answerLanguage(["山川日月星辰"], "zh-Hant")).toBe("zh-Hant");
  });
  it("is named to the model, English only where a paper in another language stands beside the question", () => {
    expect(languageHint("Total?", { language: "pt-BR", besidePaper: false })).toBe("The user writes in Portuguese. Answer in Portuguese.");
    expect(languageHint("金額", { language: "zh-Hant", besidePaper: false })).toBe("The user writes in Traditional Chinese. Answer in Traditional Chinese.");
    expect(languageHint("How much?", { language: "en", besidePaper: true })).toBe("The user writes in English. Answer in English.");
    expect(languageHint("Write a reply in German", { language: "en", besidePaper: false })).toBe("");
  });
});

describe("betterModelForLanguage", () => {
  it("Hebrew on Instant names Sharp (the only model listing he)", () => {
    expect(betterModelForLanguage(hebrew, instant, all)).toEqual({ code: "he", language: "Hebrew", model: sharp });
  });
  it("nothing when the loaded model already handles the language", () => {
    expect(betterModelForLanguage(hebrew, sharp, all)).toBeNull();
  });
  it("nothing for Latin text or when no model lists the language", () => {
    expect(betterModelForLanguage("write a paragraph", instant, all)).toBeNull();
    expect(betterModelForLanguage("Γειά σου", instant, all)).toBeNull();
  });
  it("prefers an installed candidate over one still to install", () => {
    const fastReady = { ...fast, installed: true };
    expect(betterModelForLanguage("Привет, как дела", instant, [instant, fastReady, sharp])?.model).toBe(fastReady);
    expect(betterModelForLanguage("Привет, как дела", instant, [instant, fast, { ...sharp, installed: true }])?.model.id).toBe("sharp");
  });
  it("a Korean or Chinese writer on a phone with the smaller Gemma file is not told that another model suits the language better", () => {
    const candidates = BUNDLED_MANIFEST.models.filter((m) => m.role === "chat").map((m) => ({ id: m.id, goodLanguages: m.goodLanguages, installed: m.id === "writer-e2b" }));
    const e2b = candidates.find((c) => c.installed)!;
    for (const text of ["임대차 계약은 언제 끝나나요?", "租約什麼時候到期？", "租约什么时候到期？", "契約はいつ終わりますか。"]) expect(betterModelForLanguage(text, e2b, candidates), text).toBeNull();
  });
  it("is silent without a current model", () => {
    expect(betterModelForLanguage(hebrew, null, all)).toBeNull();
  });
});

describe("LANGUAGE_NAME_BY_CODE", () => {
  it("every code the hint can produce has a language.<code> key in en.json with the English name", () => {
    const en = JSON.parse(readFileSync(join(__dirname, "../../i18n/locales/en.json"), "utf8")) as Record<string, string>;
    /* The two Chinese scripts are named here as well: detectLanguage returns them and the fit map can rate them apart. */
    expect(Object.keys(LANGUAGE_NAME_BY_CODE).sort()).toEqual(["ar", "el", "he", "ja", "ko", "ru", "zh", "zh-Hans", "zh-Hant"]);
    for (const [code, name] of Object.entries(LANGUAGE_NAME_BY_CODE)) expect(en[`language.${code}`], code).toBe(name);
  });
});
