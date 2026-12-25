import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { readInItsLanguage, scanLanguages } from "./scanLanguages";

const ALL = ["en", "he", "de", "fr", "es", "pt", "ja", "ko", "zh"];
const GERMAN = "Der Mieter hat die Wohnung und die Schlussel nicht mit dem Vermieter ubergeben.";
const ENGLISH = "The tenant is not with the landlord and the keys are for you.";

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
