import { describe, expect, it } from "vitest";
import { FailedAttempts, authOutcome, formatLockRecord, parseLockRecord } from "./attempts";

function lock(limit: number | null, stored = 0) {
  const calls = { wipes: 0, shown: 0, disk: stored };
  const attempts = new FailedAttempts({
    limit: () => limit,
    save: async (n) => void (calls.disk = n),
    show: (n) => (calls.shown = n),
    wipe: () => void calls.wipes++,
  });
  attempts.restore(stored);
  return { attempts, calls };
}

describe("wrong tries before an emergency wipe", () => {
  it("wipes once, at the limit and not before", async () => {
    const { attempts, calls } = lock(3);
    await attempts.fail();
    await attempts.fail();
    expect(calls.wipes).toBe(0);
    await attempts.fail();
    expect(calls.wipes).toBe(1);
  });

  it("goes on from the count on disk after a restart, and the limit still stands if the wipe was cut short", async () => {
    const first = lock(3);
    await first.attempts.fail();
    await first.attempts.fail();
    const second = lock(3, first.calls.disk);
    expect(second.calls.shown).toBe(2);
    await second.attempts.fail();
    expect(second.calls.wipes).toBe(1);
    expect(second.calls.disk).toBe(3);
  });

  it("starts again after the right code, and never wipes with the setting off", async () => {
    const { attempts, calls } = lock(null);
    for (let i = 0; i < 20; i++) await attempts.fail();
    expect(calls.wipes).toBe(0);
    await attempts.clear();
    expect(calls).toMatchObject({ shown: 0, disk: 0 });
  });

  it("a count that cannot be written still counts in this run", async () => {
    let wiped = false;
    const attempts = new FailedAttempts({ limit: () => 2, save: () => Promise.reject(new Error("full")), show: () => {}, wipe: () => void (wiped = true) });
    await attempts.fail();
    await attempts.fail();
    expect(wiped).toBe(true);
  });
});

describe("the lock's Keychain item", () => {
  it("reads what earlier versions wrote and keeps the count beside the hash", () => {
    expect(parseLockRecord("salt:hash")).toEqual({ salt: "salt", hash: "hash", failed: 0 });
    expect(parseLockRecord(formatLockRecord({ salt: "salt", hash: "hash", failed: 4 }))).toEqual({ salt: "salt", hash: "hash", failed: 4 });
  });

  it("a count with no passcode is not a passcode, and nothing at all is no item", () => {
    expect(parseLockRecord(formatLockRecord({ salt: "", hash: "", failed: 2 }))).toEqual({ salt: "", hash: "", failed: 2 });
    expect(formatLockRecord(parseLockRecord(null))).toBeNull();
  });
});

describe("authOutcome", () => {
  it("only a refusal is a wrong try", () => {
    expect(authOutcome({ success: true })).toBe("success");
    expect(authOutcome({ success: false, error: "authentication_failed" })).toBe("failed");
    for (const error of ["user_cancel", "system_cancel", "app_cancel", "timeout", "lockout", "unknown", "unable_to_process"]) expect(authOutcome({ success: false, error }), error).toBe("cancelled");
    for (const error of ["not_enrolled", "not_available", "passcode_not_set"]) expect(authOutcome({ success: false, error }), error).toBe("unavailable");
  });
});
