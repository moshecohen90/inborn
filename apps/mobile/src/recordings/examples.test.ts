import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cleanByCode, formOf } from "@inborn/core";
import type { Example } from "./service";

const root = join(__dirname, "../../assets/examples");
const locales = readdirSync(join(__dirname, "../../../../packages/i18n/locales")).map((f) => f.replace(".json", "")).filter((l) => l !== "pseudo");
const joint = (language: string) => (/^(ja|zh)/.test(language) ? "" : " ");

describe("the dictations inside the app", () => {
  it("are one of a lawyer and one of a doctor in every language, and nothing else", () => {
    const wanted = locales.flatMap((l) => ["lawyer", "doctor"].flatMap((who) => ["json", "m4a"].map((ext) => `example-${l}-${who}.${ext}`)));
    expect(readdirSync(root).sort()).toEqual(wanted.sort());
  });

  for (const l of locales)
    for (const [who, form] of [["lawyer", "attendance"], ["doctor", "visit"]] as const)
      it(`${l} ${who}: every place in the document points at a sentence of the recording`, () => {
        const name = join(root, `example-${l}-${who}`);
        const e = JSON.parse(readFileSync(`${name}.json`, "utf8")) as Omit<Example, "audio">;
        expect(existsSync(`${name}.m4a`)).toBe(true);
        expect(Object.keys(e).sort()).toEqual(["durationMs", "form", "items", "language", "lines", "opening", "peaks", "title"]);
        expect(e.language).toBe(l.slice(0, 2));
        expect(e.title.trim().length).toBeGreaterThan(3);
        expect(e.form).toBe(form);
        expect(e.peaks).toHaveLength(100);
        expect(Math.max(...e.peaks)).toBeLessThanOrEqual(1);
        e.lines.forEach((line, i) => {
          expect(line.no).toBe(i + 1);
          expect(line.text.trim()).toBe(line.text);
          expect(line.endMs).toBeGreaterThan(line.startMs);
          expect(line.startMs).toBeGreaterThanOrEqual(e.lines[i - 1]?.startMs ?? 0);
        });
        expect(e.lines.at(-1)!.endMs).toBeLessThanOrEqual(e.durationMs + 500);
        const sections = [...formOf(form)!.sections.map((s) => s.id), "other"];
        const placed = e.items.flatMap((i) => i.lines);
        expect(new Set(placed).size).toBe(placed.length);
        for (const i of e.items) {
          expect(sections).toContain(i.section);
          for (const no of i.lines) expect(no >= 1 && no <= e.lines.length).toBe(true);
        }
        const shown = e.lines.filter((line) => e.opening.lines.includes(line.no));
        const written = cleanByCode(shown, e.language);
        const said = shown.map((line) => line.text).join(joint(e.language));
        expect(shown).toHaveLength(e.opening.lines.length);
        expect(said.split(e.opening.dropped)).toHaveLength(2);
        expect(said.replace(e.opening.dropped, "").replace(/\s+/g, " ").trim()).toBe(written.map((line) => line.text).filter(Boolean).join(joint(e.language)));
        expect(written.filter((line) => line.check)).toHaveLength(1);
        expect(e.items.some((i) => i.lines.includes(e.opening.lines[0]!))).toBe(true);
      });
});
