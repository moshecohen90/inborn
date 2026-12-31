import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { doorFace } from "./doorFace";
import { ringFace } from "./ringFace";

const read = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");
const unread = { sent: null, downloads: 0, broken: false, asked: null, fetching: false };

it("a counter that gives no reading is shown as unknown, never as zero bytes", () => {
  const services = read("services/AppServices.tsx");
  expect(services).toContain("setCounterReads(!!s);");
  expect(services).toContain("measured: counterReads");
  expect(doorFace(true, unread)).toMatchObject({ key: "home.proof", sent: null });
  expect(ringFace(true, unread, false)).toMatchObject({ value: null, name: "proof.unmeasured" });
  const proof = read("screens/Proof/Proof.tsx");
  expect(proof).toContain('const counted = meter.kind === "counter" && meter.measured;');
  const bytes = proof.indexOf('testID="proof-counts"');
  expect(bytes).toBeGreaterThan(proof.indexOf("{counted ? ("));
});

it("a device that cannot count its own bytes gets no number", () => {
  const quiet = { ...unread, sent: 0 };
  expect(doorFace(false, quiet).sent).toBeNull();
  expect(ringFace(false, quiet, false).value).not.toBe("0 B");
});

it("the test says the counter shows zero only when it does", () => {
  expect(read("screens/Proof/AirplaneTest.tsx")).toContain('if (meter.measured) return outSince === 0 ? offlineKey("airplane.stillZero") : null;');
});
