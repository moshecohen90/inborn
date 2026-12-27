import { useEffect } from "react";
import { ramFit } from "@inborn/core";
import { useVault } from "../vault/hooks";
import type { VaultStore } from "../vault/store";
import { fileView, type FileView } from "./fileView";
import { WRITES_NOTES, phoneWriter } from "./writer";

/** `none`: this phone has too little memory for a model that may write notes. */
export type WriterView = { kind: "ready"; slow: boolean } | { kind: "none" } | FileView;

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
  if (phoneWriter.model()) return { kind: "ready", slow: phoneWriter.slow() };
  const model = vault.offered().find((m) => WRITES_NOTES.has(m.id) && ramFit(m, vault.device.ramGB) !== "no");
  return model ? fileView(vault, model) : { kind: "none" };
}
