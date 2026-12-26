/**
 * Which Security rows Settings shows: never a switch that does nothing. A browser can neither hide its tab nor block
 * screenshots, Android before 13 can only do both at once, and the failed-unlock wipe needs a lock to count.
 */
export function securityRows(os: string, lockEnabled: boolean, hidesInRecents = false): { hideInSwitcher: boolean; screenshots: boolean; panicWipe: boolean } {
  const native = os !== "web";
  return { hideInSwitcher: os === "ios" || (native && hidesInRecents), screenshots: native, panicWipe: lockEnabled };
}
