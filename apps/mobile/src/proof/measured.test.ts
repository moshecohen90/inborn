import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const read = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");

it("a counter that gives no reading is shown as unknown, never as zero bytes", () => {
  const services = read("services/AppServices.tsx");
  expect(services).toContain("setCounterReads(!!s);");
  expect(services).toContain("measured: counterReads");
  expect(read("screens/home/Home.tsx")).toContain("meter.measured ? formatBytes(meter.out)");
  const proof = read("screens/Proof/Proof.tsx");
  expect(proof).toContain("meter.measured ? formatBytes(n)");
  expect(proof).not.toMatch(/(out|in): formatBytes\(/);
  expect(proof).toContain('meter.measured && meter.out === 0 ? t("home.sentNothing")');
});

it("the test says the counter shows zero only when it does", () => {
  expect(read("screens/Proof/AirplaneTest.tsx")).toContain("meter.measured && outSince === 0");
});
