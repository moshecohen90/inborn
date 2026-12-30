import { describe, expect, it } from "vitest";
import { rmsDb } from "../src/voice/level";

describe("rmsDb", () => {
  it("is -100 for silence and 0 dBFS for full scale", () => {
    expect(rmsDb(new Int16Array(160))).toBe(-100);
    expect(rmsDb(Int16Array.from({ length: 160 }, () => 32768))).toBeCloseTo(0, 5);
  });
  it("is about -6 dB at half scale", () => {
    expect(rmsDb(Int16Array.from({ length: 160 }, () => 16384))).toBeCloseTo(-6.02, 1);
  });
});
