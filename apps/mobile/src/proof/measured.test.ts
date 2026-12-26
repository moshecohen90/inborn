import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const read = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");

it("a counter that gives no reading is shown as unknown, never as zero bytes", () => {
  const services = read("services/AppServices.tsx");
  expect(services).toContain("setCounterReads(!!s);");
  expect(services).toContain("measured: counterReads");
  expect(read("screens/home/Home.tsx")).toContain("meter.measured ? formatBytes(meter.out)");
  for (const screen of ["Proof", "AirplaneTest"]) {
    const text = read(`screens/Proof/${screen}.tsx`);
    expect(text).toContain("meter.measured ? formatBytes(n)");
    expect(text).not.toMatch(/(out|in): formatBytes\(/);
  }
});

it("the test says the counter shows zero only when it does", () => {
  expect(read("screens/Proof/AirplaneTest.tsx")).toContain("meter.measured && outSince === 0");
});
