import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const src = join(__dirname, "../src");
const fields = readdirSync(src, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".tsx"))
  .flatMap((file) => [...readFileSync(join(src, file), "utf8").matchAll(/<TextInput\b[\s\S]*?\/>/g)].map(([tag]) => ({ file, tag })));

describe("a one-line field on iPhone", () => {
  it("never carries the line height of a text step, which cuts the g and p of what is typed", () => {
    const cut = fields.filter(({ tag }) => /style=\{[\s\S]*\btype\.\w/.test(tag) && !/\bmultiline\b(?!=)/.test(tag) && !tag.includes("oneLine"));
    expect(fields.length).toBeGreaterThan(8);
    expect(cut.map(({ file }) => file)).toEqual([]);
  });
});
