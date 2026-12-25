import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { BUNDLED_MANIFEST, findModel, formatModelBytes } from "@inborn/core";
import { listModels, pickModel, removeModel, type ModelFile } from "../../adapters/tauri";
import { Button, Section } from "../../components/shell/primitives";
import { engineModelId, subscribeEngineState } from "../../engine";
import { importDisplayName, modelName, modelPurpose } from "../../lib/models";
import { ModelFileRow, RemoveFileSheet, type FileToRemove } from "./ModelFileRow";

/** The desktop app downloads nothing, so its models are the files the reader opened with it. */
export function DesktopModelFiles({ onChanged }: { onChanged: () => void }) {
  const { t } = useTranslation();
  const [files, setFiles] = useState<ModelFile[]>([]);
  const [removing, setRemoving] = useState<FileToRemove | null>(null);
  const activeId = useSyncExternalStore(subscribeEngineState, engineModelId);

  const reread = useCallback(() => {
    void listModels()
      .then(setFiles)
      .catch(() => undefined);
    onChanged();
  }, [onChanged]);
  useEffect(() => {
    reread();
    window.addEventListener("inborn:models-changed", reread);
    return () => window.removeEventListener("inborn:models-changed", reread);
  }, [reread]);

  const remove = async (id: string) => {
    await removeModel(id);
    /* The engine is chosen once per page load, so the page lets go of a model it was running. */
    if (id === activeId) window.location.reload();
  };

  return (
    <Section title={t("storage.models")}>
      {files.map(({ id, sizeBytes }) => {
        const model = findModel(BUNDLED_MANIFEST, id);
        const name = model ? modelName(t, model) : importDisplayName(id);
        const active = id === activeId;
        const askRemove = () => setRemoving({ name, bytes: sizeBytes, remove: () => void remove(id) });
        return (
          <ModelFileRow
            key={id}
            id={id}
            name={name}
            purpose={model ? modelPurpose(t, model) : undefined}
            status={active ? t("vault.web.row.inUse", { size: formatModelBytes(sizeBytes) }) : formatModelBytes(sizeBytes)}
            tone={active ? "good" : "plain"}
            actions={[{ testID: `remove-${id}`, label: t("vault.remove"), onPress: askRemove }]}
          />
        );
      })}
      <Button testID="storage-open-model" title={t("desktop.menu.importGguf")} onPress={() => void pickModel()} />
      <RemoveFileSheet file={removing} onClose={() => setRemoving(null)} />
    </Section>
  );
}
