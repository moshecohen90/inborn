import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { isReadable, readInItsLanguage, scanLanguages } from "./scanLanguages";

const ALL = ["en", "he", "de", "fr", "es", "pt", "ja", "ko", "zh"];
const GERMAN = "Der Mieter hat die Wohnung und die Schlussel nicht mit dem Vermieter ubergeben.";
const ENGLISH = "The tenant is not with the landlord and the keys are for you.";

/* What an English reading makes of a Japanese letter: letters without a language, and an unsure figure. */
const NONSENSE = "KE Ic RB SHEA EL, HEM ORR OFA DMB Red, BBO RICO SEIBUR";
const JAPANESE = "退去後に部屋を確認しました。敷金は次の費用に充てます。";
const CHINESE = "我看過房子以後，把押金用在以下的費用，剩下的錢會退還給您。";
const KOREAN = "반환이 늦어져 죄송합니다. 새 세입자를 구하지 못했습니다.";

describe("the languages a picture is read in", () => {
  it("the phone's own come first, English is always there, a language nobody bundled is skipped", () => {
    expect(scanLanguages(["de-DE", "en-US"], ALL)).toEqual(["de", "en"]);
    expect(scanLanguages(["ru-RU", "zh-Hant-TW", "ja-JP", "fr-FR"], ALL)).toEqual(["zh", "ja", "en"]);
    expect(scanLanguages([], ALL)).toEqual(["en"]);
    expect(scanLanguages(["pt-BR"], ["en-US", "pt-BR"])).toEqual(["pt", "en"]);
  });

  it("a German letter on an English phone is read again in German, and the surer reading stays", async () => {
    const read = vi.fn(async (languages: string[]) => ({ text: languages.includes("de") ? GERMAN.replace("ubergeben", "übergeben") : GERMAN, confidence: languages.includes("de") ? 0.93 : 0.7 }));
    expect((await readInItsLanguage(read, ["en"], ALL)).text).toContain("übergeben");
    expect(read.mock.calls).toEqual([[["en"]], [["de", "en"]]]);
    const worse = vi.fn(async (languages: string[]) => ({ text: GERMAN, confidence: languages.includes("de") ? 0.4 : 0.7 }));
    expect((await readInItsLanguage(worse, ["en"], ALL)).confidence).toBe(0.7);
  });

  it("a page in a language already asked for, unclear, or not bundled is read once", async () => {
    for (const [text, available] of [[ENGLISH, ALL], ["42,50", ALL], [GERMAN, ["en"]]] as const) {
      const read = vi.fn(async () => ({ text, confidence: 0.8 }));
      await readInItsLanguage(read, ["en"], available);
      expect(read).toHaveBeenCalledTimes(1);
    }
  });

  it("a page in letters nobody asked for is found by trying the others, and only one that reads as its language counts", async () => {
    const page = (right: string, text: string) => vi.fn(async (asked: string[]) => (asked.includes(right) ? { text, confidence: 0.9 } : { text: NONSENSE, confidence: asked[0] === "he" ? 0.6 : 0.35 }));
    const japanese = page("ja", JAPANESE);
    expect((await readInItsLanguage(japanese, ["en"], ALL)).text).toBe(JAPANESE);
    expect(japanese.mock.calls).toEqual([[["en"]], [["ja", "en"]]]);
    const korean = page("ko", KOREAN);
    expect((await readInItsLanguage(korean, ["de", "en"], ALL)).text).toBe(KOREAN);
    expect(korean.mock.calls).toEqual([[["de", "en"]], [["ja", "en"]], [["ko", "en"]]]);
    const nobody = page("ru", "");
    expect(await readInItsLanguage(nobody, ["en"], ALL)).toEqual({ text: NONSENSE, confidence: 0.35 });
    expect(nobody).toHaveBeenCalledTimes(5);
  });

  it("a Chinese page a Japanese reader makes something of is still found, and a poor Japanese photo stays Japanese", async () => {
    const chinese = vi.fn(async (asked: string[]) => (asked.includes("zh") ? { text: CHINESE, confidence: 0.89 } : asked.includes("ja") ? { text: JAPANESE, confidence: 0.67 } : { text: NONSENSE, confidence: 0.3 }));
    expect((await readInItsLanguage(chinese, ["ja", "en"], ALL)).text).toBe(CHINESE);
    const poor = vi.fn(async (asked: string[]) => (asked.includes("ja") ? { text: JAPANESE, confidence: 0.62 } : asked.includes("zh") ? { text: CHINESE, confidence: 0.5 } : { text: NONSENSE, confidence: 0.3 }));
    expect((await readInItsLanguage(poor, ["ja", "en"], ALL)).text).toBe(JAPANESE);
  });

  it("an empty page, a clear one and handwriting are not tried in other letters", async () => {
    for (const [text, confidence] of [["", 0.95], ["1 a b", 0.2], [NONSENSE, 0.75], [ENGLISH, 0.4]] as const) {
      const read = vi.fn(async () => ({ text, confidence }));
      await readInItsLanguage(read, ["en"], ALL);
      expect(read, text).toHaveBeenCalledTimes(1);
    }
  });

  it("guessed words are not readable, a bad fax is, and a reader that gives no figure is believed", () => {
    expect([0.39, 0.47, 0.54, 0.9, undefined].map((confidence) => isReadable({ text: "", confidence }))).toEqual([false, false, true, true, true]);
  });
});

describe("Android ships what it says it reads", () => {
  const module = path.resolve(__dirname, "../../modules/doc-extract");
  it("each bundled Tesseract file has its language tag, and each tag its file", () => {
    const files = (JSON.parse(readFileSync(path.join(module, "ocr-files.json"), "utf8")) as { file: string }[]).map((f) => path.basename(f.file, ".traineddata"));
    const kotlin = readFileSync(path.join(module, "android/src/main/java/com/inbornapp/docextract/DocExtractModule.kt"), "utf8");
    const table = [...(/tessNames = mapOf\(([\s\S]*?)\n {2}\)/.exec(kotlin)?.[1] ?? "").matchAll(/"([a-z]+)" to "([a-z_]+)"/g)];
    expect(table.map((m) => m[2]).sort()).toEqual([...files].sort());
    expect(table.map((m) => m[1])).toEqual(expect.arrayContaining(["en", "de", "es", "fr", "ja", "ko", "pt", "zh"]));
  });
});
