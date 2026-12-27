import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { turnedOffBy } from "./securityRows";

describe("the lock in Settings", () => {
  it.each([
    ["the phone, where it knows a fingerprint or a face", { kind: "android", passcodeSet: true, deviceLock: true }, "phone"],
    ["the app's own passcode", { kind: "passcode", passcodeSet: true, deviceLock: true }, "passcode"],
    ["the phone's code, where the app has none", { kind: "passcode", passcodeSet: false, deviceLock: true }, "phone"],
    ["nobody, when no code is left to ask for", { kind: "passcode", passcodeSet: false, deviceLock: false }, null],
  ] as const)("goes off by %s", (_, lock, by) => {
    expect(turnedOffBy(lock)).toBe(by);
  });

  it("asks for the old passcode before a new one takes its place", () => {
    const screen = fs.readFileSync(path.join(__dirname, "Settings.tsx"), "utf8");
    expect(screen).toContain('askPasscode(prefs.lock.enabled ? "change" : "set")');
    expect(screen.indexOf("lock.unlockWithPasscode(code)")).toBeLessThan(screen.indexOf('if (passcode === "change") setPasscode("set")'));
  });
});
