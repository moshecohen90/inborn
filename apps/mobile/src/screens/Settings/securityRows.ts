import type { BiometricKind } from "@inborn/core";

/**
 * Which Security rows Settings shows: never a switch that does nothing. A browser can neither hide its tab nor block
 * screenshots, Android before 13 can only do both at once, and the failed-unlock wipe needs a lock to count.
 */
export function securityRows(os: string, lockEnabled: boolean, hidesInRecents = false): { hideInSwitcher: boolean; screenshots: boolean; panicWipe: boolean } {
  const native = os !== "web";
  return { hideInSwitcher: os === "ios" || (native && hidesInRecents), screenshots: native, panicWipe: lockEnabled };
}

/** Who has to agree before the lock goes off. Null when neither the app nor the phone has a code any more: there is nothing left to ask for. */
export function turnedOffBy(lock: { kind: BiometricKind; passcodeSet: boolean; deviceLock: boolean }): "passcode" | "phone" | null {
  if (lock.kind !== "passcode") return "phone";
  if (lock.passcodeSet) return "passcode";
  return lock.deviceLock ? "phone" : null;
}
