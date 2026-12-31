import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Example } from "./service";

const root = join(__dirname, "../../assets/examples");
const texts = join(__dirname, "../../../../packages/i18n/locales");
const locales = readdirSync(texts).map((f) => f.replace(".json", "")).filter((l) => l !== "pseudo");

describe("the lease inside the app", () => {
  it("is there in every language, and nothing else", () => {
    expect(readdirSync(root).sort()).toEqual(locales.flatMap((l) => [`lease-${l}.json`, `lease-${l}.pdf`]).sort());
  });

  for (const l of locales)
    it(`${l}: holds what the opening shows, on the page it says`, () => {
      const e = JSON.parse(readFileSync(join(root, `lease-${l}.json`), "utf8")) as Omit<Example, "uri">;
      const t = JSON.parse(readFileSync(join(texts, `${l}.json`), "utf8")) as Record<string, string>;
      expect(Object.keys(e).sort()).toEqual(["language", "name", "pages"]);
      expect(e.language).toBe(l.slice(0, 2));
      expect(e.pages).toHaveLength(4);
      expect(t["opening.example.place"]).toContain(e.name);
      expect(t["opening.example.place"]).toMatch(/3/);
      expect(e.pages.map((p) => p.includes(t["opening.example.line"]!))).toEqual([false, false, true, false]);
      expect(readFileSync(join(root, `lease-${l}.pdf`)).subarray(0, 5).toString()).toBe("%PDF-");
    });
});
