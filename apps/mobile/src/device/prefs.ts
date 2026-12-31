/** The "explained once" flag; on the web it lives in localStorage, phones use prefs.native.ts. */
export interface DevicePrefs {
  explained?: boolean;
}

const KEY = "inborn.device.prefs";

export function loadPrefs(): DevicePrefs {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    return raw ? (JSON.parse(raw) as DevicePrefs) : {};
  } catch {
    return {};
  }
}

export function savePrefs(prefs: DevicePrefs): void {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* private mode or no storage: the flag lasts for this run only */
  }
}

/** Dev builds on phones write the guard's first read to Documents/device-guard.json (docs/engineering-log.md, measurement channel); nothing on the web. */
export function writeDevSnapshot(_snapshot: Record<string, unknown>): void {}
