import { describe, expect, it } from "vitest";
import { defaultPrefs, isPrefsLike, mergePrefs, prefsAfterWipe, recoverPrefs } from "./prefsTypes";

const good = { ...defaultPrefs(1000), lock: { ...defaultPrefs(1000).lock, enabled: true } };

describe("recoverPrefs (QA F12: prefs survive an interrupted write)", () => {
  it("prefers the primary file when it parses as prefs", () => {
    expect(recoverPrefs(good, { ...good, installedAt: 2000 })).toBe(good);
  });
  it("falls back to the backup when the primary is missing", () => {
    expect(recoverPrefs(null, good)).toBe(good);
  });
  it("falls back to the backup when the primary is a truncated or foreign value", () => {
    expect(recoverPrefs("", good)).toBe(good);
    expect(recoverPrefs({}, good)).toBe(good);
    expect(recoverPrefs({ meter: { outBytes: 1 } }, good)).toBe(good);
    expect(recoverPrefs(42, good)).toBe(good);
  });
  it("returns null when neither exists, so a fresh install starts from the defaults", () => {
    expect(recoverPrefs(null, null)).toBeNull();
    expect(mergePrefs(recoverPrefs(null, null), 5)).toEqual(defaultPrefs(5));
  });
  it("keeps the lock and the install date through the merge", () => {
    const merged = mergePrefs(recoverPrefs(undefined, good), 5);
    expect(merged.lock.enabled).toBe(true);
    expect(merged.installedAt).toBe(1000);
  });
  it("isPrefsLike accepts only objects with an install date", () => {
    expect(isPrefsLike({ installedAt: 1 })).toBe(true);
    expect(isPrefsLike({ installedAt: "yes" })).toBe(false);
    expect(isPrefsLike([])).toBe(false);
  });
});

describe("prefs of older versions", () => {
  it("a file with fields this version no longer has still loads, with its lock", () => {
    const old = { ...good, onboarded: true, voice: { hold: true }, defaultPersona: "tutor", textScale: 1.6, answerLanguage: "he", haptics: false, performance: "eco", autoPower: false, neverAutoSwitch: true, wifiOnly: false };
    expect(mergePrefs(recoverPrefs(old, null), 5)).toMatchObject({ installedAt: 1000, lock: { enabled: true } });
  });
});

describe("the opening (shown once, to a new install)", () => {
  it("waits for an install that has no prefs yet", () => {
    expect(mergePrefs(null, 5).openingSeen).toBe(false);
  });
  it("never comes to an install that was here before it", () => {
    expect(mergePrefs({ installedAt: 1 }, 5).openingSeen).toBe(true);
  });
  it("waits on when the app was closed before a choice, and keeps the profession that was tapped", () => {
    expect(mergePrefs({ ...good, openingSeen: false, leads: "medicine" }, 5)).toMatchObject({ openingSeen: false, leads: "medicine" });
  });
});

describe("the list of downloads the proof page shows", () => {
  const model = { host: "models.inbornapp.com", bytesOut: 900, bytesIn: 5_000_000, at: 3, purpose: "model" as const };
  it("outlives the launch it was made in", () => {
    expect(mergePrefs({ ...good, transfers: [model] }, 5).transfers).toEqual([model]);
  });
  it("starts empty when an older file has none", () => {
    expect(mergePrefs({ installedAt: 1 }, 5).transfers).toEqual([]);
  });
});

describe("mergePrefs theme migration (F309: 'system' becomes 'auto')", () => {
  it("migrates a pre-round-65 'system' themeMode to 'auto'", () => {
    expect(mergePrefs({ installedAt: 1, themeMode: "system" }, 5).themeMode).toBe("auto");
  });
  it("leaves 'dark' and 'light' untouched", () => {
    expect(mergePrefs({ installedAt: 1, themeMode: "dark" }, 5).themeMode).toBe("dark");
    expect(mergePrefs({ installedAt: 1, themeMode: "light" }, 5).themeMode).toBe("light");
  });
  it("defaults a fresh install to 'auto'", () => {
    expect(defaultPrefs(5).themeMode).toBe("auto");
  });
});

describe("prefsAfterWipe", () => {
  it("starts over, but what was sent and fetched since install stays countable", () => {
    const transfers = [{ host: "models.inbornapp.com", bytesOut: 2, bytesIn: 5, purpose: "model" as const, at: 1500 }];
    const meter = { outBytes: 7, inBytes: 9, lastTx: 1, lastRx: 2, since: 1000 };
    const after = prefsAfterWipe({ ...good, openingSeen: true, meter, transfers }, 9000);
    expect(after).toEqual({ ...defaultPrefs(9000), installedAt: 1000, meter, transfers });
  });
});
