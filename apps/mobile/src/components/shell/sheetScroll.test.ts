import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const read = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");

it("a shell sheet taller than the window scrolls, so its last button stays within reach", () => {
  const sheet = read("shell/Sheet.tsx");
  expect(sheet).toContain("scroll = true");
  expect(sheet).toMatch(/<ScrollView style=\{styles\.shrink\}[^>]*keyboardShouldPersistTaps="handled">\s*\{children\}/);
  expect(sheet).toContain("flexShrink: 1");
});

it("the licence sheet scrolls its text by itself and is not nested in another scroll", () => {
  expect(read("LicenceSheet.tsx")).toContain("scroll={false}");
});
