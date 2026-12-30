import { downloadPercent, formatModelBytes, type InstallState } from "@inborn/core";
import type { Translate } from "../../lib/models";
import { offlineKey } from "../../lib/offlineWording";
import { installFailureText } from "../../vault/failureText";
import { includedWithApp } from "../../vault/included";
import { justResumed, keepOpenNote } from "../../vault/keepOpen";
import type { VaultEntry } from "../../vault";
import type { ModelFileRowProps } from "./ModelFileRow";

type StatusParts = Pick<ModelFileRowProps, "status" | "tone" | "notes" | "percent">;

const PLAIN_STATES: Partial<Record<InstallState["kind"], string>> = { verifying: "vault.state.verifying", quarantined: "vault.state.quarantined" };

function deliveringParts(t: Translate, id: string, bytes: number, state: Extract<InstallState, { kind: "delivering" }>, os: string): StatusParts {
  const total = state.total || bytes;
  const percent = downloadPercent(state.bytes, total);
  const amounts = { percent, done: formatModelBytes(state.bytes), total: formatModelBytes(total) };
  const progress = state.paused ? "vault.state.paused" : justResumed(state, Date.now()) ? "vault.state.resumed" : "vault.state.delivering";
  const status = state.needsConfirmation
    ? t("vault.state.needsConfirmation")
    : state.waitingForWifi
      ? t("vault.state.waitingWifi")
      : state.waitingForNetwork
        ? t("vault.state.waitingNetwork")
        : t(progress, amounts);
  const notes = [
    ...(state.waitingForNetwork ? [{ testID: `model-offline-${id}`, text: t(offlineKey("vault.state.noInternet")) }] : []),
    ...(keepOpenNote(os, state) ? [{ testID: `model-keep-open-${id}`, text: t("vault.keepOpen") }] : []),
  ];
  return { status, percent, notes };
}

/** The line under a file's name on a phone: its size and state, or how far its download is. */
export function modelStatus(t: Translate, { model, state }: Pick<VaultEntry, "model" | "state">, { active, os }: { active: boolean; os: string }): StatusParts {
  const size = formatModelBytes(state.kind === "ready" ? state.bytes : model.bytes);
  const plain = PLAIN_STATES[state.kind];
  if (plain) return { status: `${size} · ${t(plain)}`, tone: state.kind === "quarantined" ? "bad" : "plain" };
  switch (state.kind) {
    case "delivering":
      return deliveringParts(t, model.id, model.bytes, state, os);
    case "ready": {
      const extra = active ? t("vault.inUse") : includedWithApp(model, state) ? t("vault.state.bundled") : null;
      return { status: [size, extra].filter(Boolean).join(" · "), tone: active ? "good" : "plain" };
    }
    case "needs-space":
      return { status: t("vault.state.needsSpace", { size: formatModelBytes(state.requiredBytes - state.freeBytes) }), tone: "bad" };
    case "corrupt":
      return { status: t(state.reason === "hash-mismatch" ? "vault.state.corruptHash" : "vault.state.corrupt"), tone: "bad" };
    case "failed":
      return { status: installFailureText(t, state.error, os), tone: "bad" };
    default:
      return { status: size };
  }
}
