import { useEffect } from "react";
import { downloadPercent, ramFit, type InstallState } from "@inborn/core";
import { useVault } from "../vault/hooks";
import type { VaultStore } from "../vault/store";
import { WRITES_NOTES, phoneWriter } from "./writer";

export type WriterView =
  | { kind: "ready" }
  /** This phone has too little memory for a model that may write notes. */
  | { kind: "none" }
  | { kind: "offer"; id: string; bytes: number }
  | { kind: "arriving"; id: string; bytes: number; done: number; total: number; percent: number; wait: "wifi" | "ok" | "network" | null; paused: boolean }
  | { kind: "checking"; id: string }
  | { kind: "failed"; id: string; bytes: number; state: InstallState };

/** Where the model that writes summaries stands on this phone; the tap that fetches it belongs to a screen. */
export function useWriter(): WriterView {
  const { vault } = useVault();
  const view = writerView(vault);
  /* On the phone but not the one in use: an older model may still be the recorded default. */
  const idle = view.kind === "checking" && vault.state(view.id).kind === "ready" ? view.id : null;
  useEffect(() => {
    if (idle) vault.setDefault(idle);
  }, [vault, idle]);
  return view;
}

export function writerView(vault: Pick<VaultStore, "offered" | "device" | "state">): WriterView {
  if (phoneWriter.model()) return { kind: "ready" };
  const model = vault.offered().find((m) => WRITES_NOTES.has(m.id) && ramFit(m, vault.device.ramGB) !== "no");
  if (!model) return { kind: "none" };
  const { id, bytes } = model;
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
