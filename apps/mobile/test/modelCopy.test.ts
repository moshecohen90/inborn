import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BUNDLED_MANIFEST } from "@inborn/core";
import { modelCopy } from "../src/lib/models";

const locales = join(__dirname, "../../../packages/i18n/locales");
const load = (f: string) => JSON.parse(readFileSync(join(locales, f), "utf8")) as Record<string, string>;
const en = load("en.json");
const t = (dict: Record<string, string>) => (key: string, options?: Record<string, unknown>) => dict[key] ?? String(options?.defaultValue ?? key);

describe("catalog copy has a locale key", () => {
  it("en.json repeats the goodFor line of every model the app can answer or transcribe with, word for word", () => {
    for (const m of BUNDLED_MANIFEST.models) if (m.role === "chat" || m.role === "speech") {
      expect(modelCopy(t(en), { ...m, goodFor: "no key" }), m.id).toBe(m.goodFor);
    }
  });
  it("resolves the user's language and never leaves a raw key on screen", () => {
    const ja = load("ja.json");
    const instant = BUNDLED_MANIFEST.models.find((m) => m.id === "instant")!;
    expect(modelCopy(t(ja), instant)).toBe(ja["models.copy.instant.goodFor"]);
    expect(modelCopy(t(ja), instant)).not.toBe(instant.goodFor);
  });
  it("falls back to the manifest line for an imported file, which has no key", () => {
    expect(modelCopy(t(load("zh-Hant.json")), { id: "import:Qwen3.5-0.8B-Q4_K_M.gguf", goodFor: "Imported by you." })).toBe("Imported by you.");
  });
  it("shows nothing where the catalog says nothing", () => {
    expect(modelCopy(t(en), { id: "import:x.gguf", goodFor: "" })).toBe("");
  });
});
