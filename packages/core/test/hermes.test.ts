import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const root = join(__dirname, "../../..");
const shipped = (dir: string): string[] =>
  readdirSync(join(root, dir), { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !/\.(test|d)\.tsx?$/.test(f))
    .map((f) => join(dir, f));

/* On the phone `match.groups` is undefined: the item page of every dictation stayed empty while these tests, in Node, passed. */
it("no regular expression names its groups: the phone's engine does not fill them", () => {
  const named = ["packages/core/src", "apps/mobile/src"].flatMap(shipped).filter((f) => /\(\?<[A-Za-z]|\.groups\b/.test(readFileSync(join(root, f), "utf8")));
  expect(named).toEqual([]);
});
