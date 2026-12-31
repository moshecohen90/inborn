import { useEffect, useState, useSyncExternalStore } from "react";
import { Platform, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { paywallFor, ramFit } from "@inborn/core";
import { DownloadConfirm, type PendingDownload } from "../../components/chat/DownloadConfirm";
import { Section } from "../../components/shell/primitives";
import { engineModelId, resetEngine, subscribeEngineState } from "../../engine";
import { modelName, modelPurpose } from "../../lib/models";
import { openPaywall, useEntitlement } from "../../licence";
import { useAppServices } from "../../services/AppServices";
import { useTheme } from "../../services/theme";
import { useType } from "../../services/type";
import { useVault, type VaultEntry } from "../../vault";
import { includedWithApp } from "../../vault/included";
import { userTap } from "../../vault/intent";
import { offeredHere } from "../../vault/offered";
import { ModelFileRow, RemoveFileSheet, type FileAction, type FileToRemove } from "./ModelFileRow";
import { modelStatus } from "./modelStatus";
import { useDevModels } from "./useDevModels";

/** Every model file on this phone, then the ones it can still download. */
export function ModelFiles({ onChanged }: { onChanged: () => void }) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const type = useType();
  const { vault, entries } = useVault();
  const { tier } = useEntitlement();
  const { modelChanged } = useAppServices();
  const [pending, setPending] = useState<PendingDownload | null>(null);
  const [removing, setRemoving] = useState<FileToRemove | null>(null);
  /* After a memory switch the engine runs a smaller model than the chosen one, and "In use" is the one that runs. */
  const running = useSyncExternalStore(subscribeEngineState, engineModelId);
  const activeId = running ?? vault.activeModel()?.model.id;

  useEffect(() => vault.recheckSpace(), [vault]);
  useEffect(() => {
    void vault.ready().then(() => vault.requestKnownPacks());
  }, [vault]);
  useDevModels();

  const here = entries.filter((e) => e.state.kind !== "not-installed");
  const offered = entries.filter((e) => e.state.kind === "not-installed" && offeredHere(e.model, vault.device.ramGB) && e.plan && ramFit(e.model, vault.device.ramGB) !== "no");
  const installed = here.filter((e) => e.state.kind === "ready").map((e) => e.model.id).join();
  useEffect(onChanged, [installed, onChanged]);

  const remove = async (id: string) => {
    const loaded = id === activeId;
    if (loaded) await resetEngine();
    await vault.remove(id);
    if (loaded) modelChanged();
  };
  const askDownload = ({ model }: VaultEntry) => {
    if (paywallFor(tier, { kind: "model", proOnly: !!model.proOnly })) return openPaywall("model");
    setPending({ id: model.id, bytes: model.bytes, run: () => void vault.install(model.id, userTap(model.bytes)) });
  };

  const actionsOf = (entry: VaultEntry): FileAction[] => {
    const { model, state, plan } = entry;
    const id = model.id;
    const removeAction: FileAction = { testID: `remove-${id}`, label: t("vault.remove"), onPress: () => setRemoving({ name: modelName(t, model), bytes: state.kind === "ready" ? state.bytes : model.bytes, remove: () => void remove(id) }) };
    switch (state.kind) {
      case "not-installed":
        return [{ testID: `install-${id}`, label: t("vault.confirm.go"), onPress: () => askDownload(entry) }];
      case "delivering":
        return [
          ...(state.paused && plan ? [{ testID: `resume-${id}`, label: t("vault.resume"), onPress: () => void vault.resume(id, userTap(model.bytes)) }] : []),
          ...(!state.paused && !state.waitingForNetwork && plan?.via === "https" ? [{ testID: `pause-${id}`, label: t("vault.pause"), onPress: () => void vault.pause(id) }] : []),
          { testID: `cancel-${id}`, label: t("vault.cancel"), onPress: () => void vault.cancel(id) },
        ];
      case "verifying":
        return [{ testID: `cancel-${id}`, label: t("vault.cancel"), onPress: () => void vault.cancel(id) }];
      case "ready":
      case "quarantined":
        return includedWithApp(model, state) ? [] : [removeAction];
      default:
        return plan ? [{ testID: `retry-${id}`, label: t("vault.retry"), onPress: () => askDownload(entry) }] : [removeAction];
    }
  };

  return (
    <Section title={t("storage.models")}>
      {vault.manifestStatus.ok ? null : (
        <Text testID="manifest-warning" style={[type.bodySmall, { color: theme.danger }]}>
          {t("vault.manifest.bad")}
        </Text>
      )}
      {[...here, ...offered].map((entry) => (
        <ModelFileRow
          key={entry.model.id}
          id={entry.model.id}
          name={modelName(t, entry.model)}
          purpose={entry.stray ? t("vault.stray.status") : modelPurpose(t, entry.model)}
          {...modelStatus(t, entry, { active: entry.model.id === activeId, os: Platform.OS })}
          actions={actionsOf(entry)}
        />
      ))}
      <DownloadConfirm pending={pending} theme={theme} onClose={() => setPending(null)} />
      <RemoveFileSheet file={removing} onClose={() => setRemoving(null)} />
    </Section>
  );
}
