/** The only hosts the app may ever open a socket to, per platform (spec §5.1). Android: none, the store delivers. */
export const MODELS_HOST = "models.inbornapp.com";

export type NetworkPlatform = "android" | "ios" | "web" | "desktop";

export interface AllowlistEntry {
  host: string;
  /** "store" = the OS/store fetches, not the app; "explicit" = only after the user taps a download. */
  when: "never" | "store" | "explicit";
}

export const networkAllowlist = (platform: NetworkPlatform): AllowlistEntry[] => (platform === "android" ? [] : [{ host: MODELS_HOST, when: "explicit" }]);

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
