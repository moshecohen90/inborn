import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

it("a result made from part of a long text never replaces the whole of it", () => {
  const sheet = readFileSync(join(__dirname, "QuickActionsSheet.tsx"), "utf8");
  expect(sheet).toContain("onReplace && !clipped.truncated ? (");
});
