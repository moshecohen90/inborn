import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const item = readFileSync(join(__dirname, "Item.tsx"), "utf8");

it("a document that was not written yet is neither shared nor offered in the menu", () => {
  expect(item).toMatch(/shownForm = made \? form : null/);
  expect(item.match(/form=\{shownForm\}/g)).toHaveLength(2);
});

it("using a version of a sentence keeps the reader on the text", () => {
  expect(item).toContain('const stay = useCallback(() => setView("text"), [])');
  expect(item).toContain("onUse={stay}");
});
