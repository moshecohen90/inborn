import type { Form, FormId, MeterState, TransferRecord } from "@inborn/core";
import type { ThemeMode } from "@inborn/ui";

/** Shows the opening once more on a phone that has been in use. */
export const DEV_OPENING = process.env.EXPO_PUBLIC_DEV_OPENING === "1";

export type AutoDeleteDays = 0 | 1 | 7 | 30;

export interface LockPrefs {
  enabled: boolean;
  timeoutSec: number;
  hideInSwitcher: boolean;
  screenshotProtection: boolean;
  /** null = off; otherwise wipe after this many failed unlock attempts. */
  wipeAfterFailed: number | null;
}

export interface Prefs {
  installedAt: number;
  themeMode: ThemeMode;
  /** null = follow the device. */
  locale: string | null;
  lock: LockPrefs;
  lockReminderShown: boolean;
  autoDeleteDays: AutoDeleteDays;
  clipboardExpirySec: number;
  /** Family-safe mode (§11.1 Guideline 1.2): on by default, adults may turn it off in Settings. */
  contentSafety: boolean;
  /** The document a new dictation becomes by itself; null = not chosen yet, "clean" = its text only. */
  dictationForm: FormId | "clean" | null;
  openingSeen: boolean;
  /** The profession chosen in the opening: its forms and its example come first. */
  leads: Form["group"] | null;
  meter: MeterState;
  /** What the app itself fetched since it was installed: "since install" on the proof page is true only if this outlives a launch. */
  transfers: TransferRecord[];
}

export const defaultPrefs = (now: number): Prefs => ({
  installedAt: now,
  themeMode: "auto",
  locale: null,
  lock: { enabled: false, timeoutSec: 0, hideInSwitcher: true, screenshotProtection: false, wipeAfterFailed: null },
  lockReminderShown: false,
  autoDeleteDays: 0,
  clipboardExpirySec: 0,
  contentSafety: true,
  dictationForm: null,
  openingSeen: false,
  leads: null,
  meter: { outBytes: 0, inBytes: 0, lastTx: 0, lastRx: 0, since: now },
  transfers: [],
});

/** Settings after "Delete everything". The proof says "since install", so its date, count and downloads outlive the wipe. */
export const prefsAfterWipe = (old: Prefs, now: number): Prefs => ({
  ...defaultPrefs(now),
  installedAt: old.installedAt,
  meter: old.meter,
  transfers: old.transfers,
});

/** A stored value the app can trust as prefs: an object carrying its install date (partial files and "null" are not). */
export const isPrefsLike = (raw: unknown): raw is Partial<Prefs> & { installedAt: number } => typeof raw === "object" && raw !== null && typeof (raw as { installedAt?: unknown }).installedAt === "number";

/** The primary file when it is usable, else the last good copy: a write cut short by the OS never resets the lock or the theme (QA F12). */
export function recoverPrefs(primary: unknown, backup: unknown): unknown {
  if (isPrefsLike(primary)) return primary;
  if (isPrefsLike(backup)) return backup;
  return primary ?? backup ?? null;
}

/** Unknown or missing fields fall back to defaults so an older prefs file never breaks boot; whoever has one is past the opening. */
export function mergePrefs(raw: unknown, now: number): Prefs {
  const d = defaultPrefs(now);
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Partial<Prefs> & { themeMode?: ThemeMode | "system" };
  const merged = { ...d, ...r, openingSeen: r.openingSeen ?? !DEV_OPENING, lock: { ...d.lock, ...(r.lock ?? {}) }, meter: { ...d.meter, ...(r.meter ?? {}) }, transfers: Array.isArray(r.transfers) ? r.transfers : [] };
  // F309: pre-round-65 prefs stored the old "system" value; it means the same thing "auto" means now.
  if ((merged.themeMode as string) === "system") merged.themeMode = "auto";
  return merged;
}
