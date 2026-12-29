import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const DIR = path.resolve(__dirname, "../locales");
const texts = (file: string) => (JSON.parse(readFileSync(path.join(DIR, file), "utf8")) as { ios: Record<string, string> }).ios;
const english = texts("en.json");

describe("what iOS says when it asks for a permission", () => {
  it.each(readdirSync(DIR))("%s has every question, each in its own words", (file) => {
    expect(Object.keys(texts(file)).sort()).toEqual(Object.keys(english).sort());
    if (file !== "en.json") for (const [key, text] of Object.entries(texts(file))) expect(text).not.toBe(english[key]);
  });

  it("speaks to a German reader as the app does, with Sie", () => {
    expect(Object.values(texts("de.json")).join(" ")).not.toMatch(/\b(du|dich|dir|dein\w*)\b/i);
  });

  it("leaves no question to be written in the app's configuration", () => {
    expect(readFileSync(path.resolve(DIR, "../app.config.ts"), "utf8")).not.toMatch(/Permission: "/);
  });
});
