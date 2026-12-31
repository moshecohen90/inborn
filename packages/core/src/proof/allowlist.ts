import { APP_ORIGIN, MODELS_ORIGIN } from "../site/origins";

const hostOf = (origin: string): string => origin.replace(/^https:\/\//, "");

/** Our three hosts. No other host may be opened by the app; `test/network-surface.test.ts` holds the code to it. */
export const MODELS_HOST = hostOf(MODELS_ORIGIN);
export const APP_HOST = hostOf(APP_ORIGIN);
/** The desktop app's update check; the same host as `UPDATE_HOST` in `apps/desktop/src-tauri/src/updater.rs`. */
export const UPDATES_HOST = "updates.inbornapp.com";

export type NetworkPlatform = "android" | "ios" | "web" | "desktop";

export interface AllowlistEntry {
  host: string;
  /** "models" and "update" only after a tap; "page" = the browser loading Inborn itself. */
  use: "models" | "update" | "page";
}

/** Android: none, Google Play delivers. The computer app imports its model as a file, so it has the update check alone. */
const ALLOWED: Record<NetworkPlatform, AllowlistEntry[]> = {
  android: [],
  ios: [{ host: MODELS_HOST, use: "models" }],
  web: [
    { host: APP_HOST, use: "page" },
    { host: MODELS_HOST, use: "models" },
  ],
  desktop: [{ host: UPDATES_HOST, use: "update" }],
};

export const networkAllowlist = (platform: NetworkPlatform): AllowlistEntry[] => ALLOWED[platform];

export interface TransferRecord {
  host: string;
  bytesOut: number;
  bytesIn: number;
  at: number;
  purpose: "model" | "other";
}

/** The network log (S50): everything the app itself transferred, in order. */
export class NetworkLog {
  private readonly records: TransferRecord[] = [];
  private readonly listeners = new Set<() => void>();

  record(r: TransferRecord): void {
    this.records.push(r);
    for (const l of this.listeners) l();
  }
  clear(): void {
    this.records.length = 0;
    for (const l of this.listeners) l();
  }
  list(): readonly TransferRecord[] {
    return this.records;
  }
  totals(): { out: number; in: number; connections: number } {
    return this.records.reduce((a, r) => ({ out: a.out + r.bytesOut, in: a.in + r.bytesIn, connections: a.connections + 1 }), { out: 0, in: 0, connections: 0 });
  }
  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}

/** Roughly how a request looks on the wire: method, path, host and the few headers we send. Counted as OUT bytes (S50 honesty). */
export function requestBytes(url: string, method = "GET"): number {
  const u = new URL(url);
  return method.length + u.pathname.length + u.search.length + u.host.length + 160;
}
