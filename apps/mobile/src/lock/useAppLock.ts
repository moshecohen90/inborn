import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { shouldLock, type BiometricKind } from "@inborn/core";
import type { LockPrefs } from "../services/prefsTypes";
import { FailedAttempts, type AuthOutcome } from "./attempts";
import { authenticate, detectBiometricKind, deviceHasLock } from "./biometrics";
import { hasPasscode, readFailed, setPasscode, verifyPasscode, writeFailed } from "./passcode";

export interface AppLock {
  kind: BiometricKind;
  ready: boolean;
  locked: boolean;
  /** True while the app is not in the foreground (switcher, notification shade): the privacy cover shows. */
  covered: boolean;
  failed: number;
  passcodeSet: boolean;
  /** The phone's own code opens the app when no passcode of ours is set. */
  deviceLock: boolean;
  lockNow(): void;
  /** Biometric prompt; resolves true when unlocked. */
  unlock(prompt: string, cancel: string): Promise<boolean>;
  unlockWithPasscode(code: string): Promise<boolean>;
  setPasscode(code: string): Promise<void>;
  /** Re-reads the Keychain (after an emergency wipe deleted the passcode). */
  refresh(): Promise<void>;
}

interface Options {
  prefs: LockPrefs;
  onWipe: () => void | Promise<void>;
}

/** Lock state machine (spec §5.7, S53): locks on cold start and after the timeout in the background. */
export function useAppLock({ prefs, onWipe }: Options): AppLock {
  const [kind, setKind] = useState<BiometricKind>("passcode");
  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(prefs.enabled);
  const [covered, setCovered] = useState(false);
  const [failed, setFailed] = useState(0);
  const [passcodeSet, setPasscodeSet] = useState(false);
  const [deviceLock, setDeviceLock] = useState(false);
  const backgroundedAt = useRef<number | null>(null);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const wipeRef = useRef(onWipe);
  wipeRef.current = onWipe;
  const [attempts] = useState(() => new FailedAttempts({ limit: () => prefsRef.current.wipeAfterFailed, save: writeFailed, show: setFailed, wipe: () => wipeRef.current() }));
  const trying = useRef(false);
  const asking = useRef(false);

  /* Fingerprints can be removed, or a phone code added, while the app is away. */
  const readDevice = useCallback(async () => {
    const [k, own] = await Promise.all([detectBiometricKind(), deviceHasLock()]);
    setKind(k);
    setDeviceLock(own);
  }, []);

  useEffect(() => {
    let alive = true;
    Promise.all([readDevice(), hasPasscode().catch(() => false), readFailed().catch(() => 0)]).then(([, has, tries]) => {
      if (!alive) return;
      setPasscodeSet(has);
      attempts.restore(tries);
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [attempts, readDevice]);

  useEffect(() => {
    if (!prefs.enabled) setLocked(false);
  }, [prefs.enabled]);

  useEffect(() => {
    const onChange = (s: AppStateStatus) => {
      if (s === "active") {
        const p = prefsRef.current;
        if (shouldLock(p.enabled, backgroundedAt.current, Date.now(), p.timeoutSec)) setLocked(true);
        backgroundedAt.current = null;
        setCovered(false);
        void readDevice();
      } else {
        // "inactive" also fires for the Face ID sheet and system alerts, and Android 10 and older send the app to "background" for the phone's own code screen: neither counts as leaving.
        if (s === "background" && !asking.current) backgroundedAt.current ??= Date.now();
        setCovered(true);
      }
    };
    const sub = AppState.addEventListener("change", onChange);
    return () => sub.remove();
  }, [readDevice]);

  const settle = useCallback(
    async (outcome: AuthOutcome) => {
      if (outcome === "success") {
        setLocked(false);
        await attempts.clear();
        return true;
      }
      if (outcome === "failed") await attempts.fail();
      return false;
    },
    [attempts],
  );
  const unlock = useCallback(
    async (prompt: string, cancel: string) => {
      asking.current = true;
      const outcome = await authenticate(prompt, cancel);
      asking.current = false;
      if (outcome !== "success" && AppState.currentState === "background") backgroundedAt.current ??= Date.now();
      return settle(outcome);
    },
    [settle],
  );
  const unlockWithPasscode = useCallback(
    async (code: string) => {
      /* A second code while the first is still being checked is a double tap, not a wrong try. */
      if (trying.current) return false;
      trying.current = true;
      try {
        return await settle((await verifyPasscode(code)) ? "success" : "failed");
      } finally {
        trying.current = false;
      }
    },
    [settle],
  );

  return useMemo<AppLock>(
    () => ({
      kind,
      ready,
      locked,
      covered,
      failed,
      passcodeSet,
      deviceLock,
      lockNow: () => setLocked(true),
      unlock,
      unlockWithPasscode,
      setPasscode: async (code) => {
        await setPasscode(code);
        setPasscodeSet(true);
        attempts.restore(0);
      },
      refresh: async () => {
        setPasscodeSet(await hasPasscode());
        setLocked(false);
        attempts.restore(await readFailed());
      },
    }),
    [kind, ready, locked, covered, failed, passcodeSet, deviceLock, attempts, unlock, unlockWithPasscode],
  );
}
