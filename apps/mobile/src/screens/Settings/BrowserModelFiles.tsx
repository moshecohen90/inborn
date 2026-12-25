import { useEffect, useReducer, useState } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { BUNDLED_MANIFEST, findModel, formatModelBytes } from "@inborn/core";
import { Button, Section } from "../../components/shell/primitives";
import { modelName, modelPurpose } from "../../lib/models";
import { useTheme } from "../../services/theme";
import { useType } from "../../services/type";
import { onStoredModels, refreshStoredModels, removeWebExtension, removeWebModel, switchWebModel, webBoot, webStoredState, type WebBoot } from "../../web/boot";
import type { WebModelChoice } from "../../web/modelChoice";
import { removable, storedLine } from "../../web/storedModels";
import { ModelFileRow, RemoveFileSheet, type FileAction, type FileToRemove } from "./ModelFileRow";

const HERE = "/settings/storage";

/** Every model this browser holds or can download, and what an older version left beside them. */
export function BrowserModelFiles({ onChanged }: { onChanged: () => void }) {
  const { t } = useTranslation();
  const [, reread] = useReducer((n: number) => n + 1, 0);
  const [removing, setRemoving] = useState<FileToRemove | null>(null);
  const boot = webBoot();

  useEffect(() => {
    const off = onStoredModels(() => {
      reread();
      onChanged();
    });
    /* A download that finished after this page loaded is on disk now; the rows follow the disk, not the load. */
    void refreshStoredModels();
    return off;
  }, [onChanged]);

  return (
    <Section title={t("storage.models")}>
      <EngineNote boot={boot} />
      {boot.engine === "chrome-nano" ? null : boot.choices.map((c) => <ChoiceRow key={c.source.id} boot={boot} choice={c} onRemove={setRemoving} />)}
      {boot.extensions.map(({ id, bytes }) => {
        const model = findModel(BUNDLED_MANIFEST, id);
        if (!model) return null;
        const name = modelName(t, model);
        const remove = () => setRemoving({ name, bytes, remove: () => void removeWebExtension(id) });
        return <ModelFileRow key={id} id={id} name={name} purpose={modelPurpose(t, model)} status={formatModelBytes(bytes)} actions={[{ testID: `remove-${id}`, label: t("vault.remove"), onPress: remove }]} />;
      })}
      <RemoveFileSheet file={removing} onClose={() => setRemoving(null)} />
    </Section>
  );
}

function EngineNote({ boot }: { boot: WebBoot }) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const type = useType();
  if (boot.engine === "chrome-nano") return <Text style={[type.bodySmall, { color: theme.text2 }]}>{`${t("web.engine.chrome")}. ${t("vault.web.status.chrome")}`}</Text>;
  /* No catalog is not "nothing to download": the list is empty because it could not be read (B1). */
  if (boot.source || !boot.catalogError) return null;
  return (
    <>
      <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("web.catalog.explain")}</Text>
      <Button testID="storage-catalog-retry" title={t("web.catalog.retry")} onPress={() => location.reload()} />
    </>
  );
}

function ChoiceRow({ boot, choice: { source, model }, onRemove }: { boot: WebBoot; choice: WebModelChoice; onRemove: (file: FileToRemove) => void }) {
  const { t } = useTranslation();
  const state = webStoredState(boot, source.id);
  const line = storedLine(state, formatModelBytes);
  const name = model ? modelName(t, model) : source.name;
  const actions: FileAction[] = [];
  if (state.kind !== "in-use") actions.push({ testID: `use-${source.id}`, label: t(state.kind === "installed" ? "vault.use" : "web.models.choose"), onPress: () => void switchWebModel(source.id, { to: HERE }) });
  if (removable(state)) actions.push({ testID: `remove-${source.id}`, label: t("vault.remove"), onPress: () => onRemove({ name, bytes: state.kind === "partial" ? state.have : state.bytes, remove: () => void removeWebModel(source.id, HERE) }) });
  return <ModelFileRow id={source.id} name={name} purpose={model ? modelPurpose(t, model) : undefined} status={t(line.key, line.params)} tone={state.kind === "in-use" ? "good" : "plain"} actions={actions} />;
}
