/** What the Keychain item of the lock holds: the salted hash, and the wrong tries since the last right one. */
export interface LockRecord {
  salt: string;
  /** Empty when no passcode is set and only the count is kept. */
  hash: string;
  failed: number;
}

export function parseLockRecord(raw: string | null): LockRecord {
  const [salt = "", hash = "", failed = ""] = (raw ?? "").split(":");
  return { salt, hash, failed: Number.parseInt(failed, 10) || 0 };
}

/** null: nothing worth an item. */
export function formatLockRecord({ salt, hash, failed }: LockRecord): string | null {
  if (!hash && !failed) return null;
  return failed ? `${salt}:${hash}:${failed}` : `${salt}:${hash}`;
}

interface Deps {
  limit: () => number | null;
  /** Keeps the count over a restart. */
  save: (failed: number) => Promise<void>;
  show: (failed: number) => void;
  wipe: () => void | Promise<void>;
}

/** The wrong tries before an emergency wipe (S53). The count is on disk before the try is answered, and the wipe is called once. */
export class FailedAttempts {
  private failed = 0;

  constructor(private readonly deps: Deps) {}

  restore(failed: number): void {
    this.failed = failed;
    this.deps.show(failed);
  }

  async fail(): Promise<void> {
    this.restore(this.failed + 1);
    await this.keep();
    const limit = this.deps.limit();
    if (!limit || this.failed < limit) return;
    try {
      await this.deps.wipe();
    } catch (e: unknown) {
      console.warn("[lock] wipe", e);
    }
  }

  async clear(): Promise<void> {
    if (!this.failed) return;
    this.restore(0);
    await this.keep();
  }

  private keep(): Promise<void> {
    return this.deps.save(this.failed).catch((e: unknown) => console.warn("[lock] count not kept", e));
  }
}

/** Only a refused face, finger or code is a wrong try: a prompt that timed out in a pocket must not count towards a wipe. */
export function authOutcome(r: { success: boolean; error?: string }): AuthOutcome {
  if (r.success) return "success";
  if (r.error === "authentication_failed") return "failed";
  return r.error === "not_enrolled" || r.error === "not_available" || r.error === "passcode_not_set" ? "unavailable" : "cancelled";
}

export type AuthOutcome = "success" | "failed" | "cancelled" | "unavailable";
