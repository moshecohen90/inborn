import { downloadPercent, type InstallState } from "@inborn/core";
import type { VaultStore } from "../vault/store";

/** Where one file a screen offers stands on this phone. */
export type FileView =
  | { kind: "offer"; id: string; bytes: number }
  | { kind: "arriving"; id: string; bytes: number; done: number; total: number; percent: number; wait: "wifi" | "ok" | "network" | null; paused: boolean }
  | { kind: "checking"; id: string }
  | { kind: "failed"; id: string; bytes: number; state: InstallState };

export function fileView(vault: Pick<VaultStore, "state">, { id, bytes }: { id: string; bytes: number }): FileView {
  const s = vault.state(id);
  switch (s.kind) {
    case "delivering": {
      const total = s.total || bytes;
      const wait = s.needsConfirmation ? "ok" : s.waitingForWifi ? "wifi" : s.waitingForNetwork ? "network" : null;
      return { kind: "arriving", id, bytes, done: s.bytes, total, percent: downloadPercent(s.bytes, total), wait, paused: s.paused };
    }
    case "verifying":
    case "ready":
      return { kind: "checking", id };
    case "needs-space":
    case "corrupt":
    case "quarantined":
    case "failed":
      return { kind: "failed", id, bytes, state: s };
    default:
      return { kind: "offer", id, bytes };
  }
}
