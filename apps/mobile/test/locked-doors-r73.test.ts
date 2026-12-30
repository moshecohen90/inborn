import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "../src");
function* walk(dir: string): Generator<string> {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.tsx$/.test(f) && !/\.test\./.test(f)) yield p;
  }
}
const sources = [...walk(root)].map((p) => ({ path: p.slice(root.length + 1), src: readFileSync(p, "utf8") }));

/** F339. A paid lock never greys a control out: the locked tap is the value moment (§12.3), so it has to reach S60 with its reason. */
describe("F339 · no locked door is dead or reasonless", () => {
  it("no control is disabled by a paywall lock", () => {
    const dead = sources.flatMap((s) => [...s.src.matchAll(/disabled=\{([^}]*)\}/g)].filter((m) => /(?<![\w!.])locked\b|\w+Locked\b/.test(m[1]!)).map((m) => `${s.path}: ${m[0]}`));
    expect(dead).toEqual([]);
  });
  it("no PRO chip is left without a handler or a reason", () => {
    const bare = sources.filter((s) => /<ProTag\s*\/>/.test(s.src)).map((s) => s.path);
    expect(bare).toEqual([]);
  });
});
