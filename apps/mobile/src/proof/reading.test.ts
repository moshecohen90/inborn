import { describe, expect, it } from "vitest";
import type { TransferRecord } from "@inborn/core";
import { readProof } from "./reading";

const rec = (at: number, purpose: TransferRecord["purpose"] = "model"): TransferRecord => ({ host: "models.inbornapp.com", bytesOut: 200, bytesIn: 10, at, purpose });
const phone = { kind: "log" as const, measured: true, out: 200 };

describe("what the proof ring shows", () => {
  it("Android: the bytes of the counter, broken at the first one", () => {
    expect(readProof({ kind: "counter", measured: true, out: 0 }, [], 0, false)).toMatchObject({ sent: 0, broken: false });
    expect(readProof({ kind: "counter", measured: true, out: 1 }, [], 0, false)).toMatchObject({ sent: 1, broken: true });
  });

  it("Android: no reading is no number and no verdict, never a zero", () => {
    expect(readProof({ kind: "counter", measured: false, out: 40 }, [], 0, false)).toMatchObject({ sent: null, broken: false });
  });

  it("elsewhere: never a number of bytes, only the downloads since the app was opened, and one that was asked for never breaks the ring", () => {
    expect(readProof(phone, [rec(5)], 10, false)).toEqual({ sent: null, downloads: 0, broken: false, asked: null, fetching: false });
    expect(readProof(phone, [rec(5), rec(12)], 10, false)).toMatchObject({ sent: null, downloads: 1, broken: false, asked: { at: 12 } });
  });

  it("elsewhere: anything else that was opened breaks it, from an earlier run too", () => {
    expect(readProof(phone, [rec(5, "other")], 10, false).broken).toBe(true);
  });
});
