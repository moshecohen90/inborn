import { useCallback, useEffect, useState } from "react";
import { Platform, StyleSheet, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { formatBytes, formatModelBytes } from "@inborn/core";
import { useTheme } from "../../services/theme";
import { useAppServices } from "../../services/AppServices";
import { Screen } from "../../components/shell/Screen";
import { Button, Row, Section, Segmented } from "../../components/shell/primitives";
import { Sheet } from "../../components/shell/Sheet";
import { ModelFiles } from "./ModelFiles";
import { WipeSheet } from "./WipeSheet";
import { storageSizes, type StorageSizes } from "./storageSizes";
import { useType } from "../../services/type";
import type { AutoDeleteDays } from "../../services/prefsTypes";
import { DurableStorage } from "../../web/DurableStorage";

const AUTO_DELETE: AutoDeleteDays[] = [0, 1, 7, 30];

/** S51: what is stored, where, how much, and how to delete it. */
export function Storage() {
  const type = useType();
  const { t } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const { store, storageKind, prefs, updatePrefs, chatsDeleted } = useAppServices();
  const [sizes, setSizes] = useState<StorageSizes | null>(null);
  const [confirmChats, setConfirmChats] = useState(false);
  const [failed, setFailed] = useState(false);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [tick, setTick] = useState(0);
  const remeasure = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    let alive = true;
    storageSizes()
      .then((s) => {
        if (alive) setSizes(s);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [tick]);

  const deleteChats = async () => {
    try {
      const ids = (await store.listChats()).map((c) => c.id);
      await store.deleteChats(ids);
      chatsDeleted(ids);
      setConfirmChats(false);
      remeasure();
    } catch (e: unknown) {
      console.warn("[storage] delete chats", e);
      setFailed(true);
    }
  };
  const askChats = () => {
    setFailed(false);
    setConfirmChats(true);
  };
  const phone = Platform.OS !== "web";
  const size = (n: number | null | undefined) => (n === null || n === undefined ? "—" : formatBytes(n));

  return (
    <Screen header={{ back: true, title: t("storage.title") }} testID="storage">
      <Section title={t("storage.stored")}>
        {phone ? <Row testID="storage-recordings" label={t("storage.recordings")} sub={t("storage.files.sub")} value={size(sizes?.recordings)} /> : null}
        {phone ? <Row testID="storage-documents" label={t("storage.papers")} sub={t("storage.files.sub")} value={size(sizes?.documents)} /> : null}
        <Row testID="storage-chats" label={phone ? t("storage.texts") : t("storage.chats")} sub={t(storageKind === "sqlcipher" ? "storage.chats.encrypted" : storageKind === "indexeddb" ? "storage.chats.browser" : "storage.chats.memory")} value={size(sizes?.chats)} />
        {phone ? null : <Row testID="storage-documents" label={t("storage.documents")} sub={storageKind === "indexeddb" ? t("storage.chats.browser") : undefined} value={size(sizes?.documents)} />}
        <Row testID="storage-models" label={t("storage.models")} sub={t(Platform.OS === "web" && storageKind !== "sqlcipher" ? "storage.models.web" : "storage.models.sub")} value={sizes?.models === null || sizes?.models === undefined ? "—" : formatModelBytes(sizes.models)} />
        <Row testID="storage-reports" label={t("storage.reports")} sub={t("reports.row")} onPress={() => router.push("/settings/reports")} chevron />
        <DurableStorage theme={theme} />
      </Section>
      <ModelFiles onChanged={remeasure} />
      <Text testID="storage-backup" style={[type.bodySmall, styles.note, { color: theme.text2 }]}>{t(Platform.OS === "web" ? "storage.backup.web" : Platform.OS === "android" ? "storage.backup.android" : "storage.backup")}</Text>
      <Text style={[type.bodySmall, { color: theme.text3 }]}>{t("storage.noSync")}</Text>
      <Section title={t("storage.actions")}>
        <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("settings.security.autoDelete")}</Text>
        <Segmented<AutoDeleteDays>
          testID="auto-delete"
          options={AUTO_DELETE.map((d) => ({ value: d, label: d === 0 ? t("settings.off") : t("settings.security.days", { count: d }) }))}
          value={prefs.autoDeleteDays}
          onChange={(d) => updatePrefs({ autoDeleteDays: d })}
        />
        <Text testID="auto-delete-sub" style={[type.bodySmall, { color: theme.text3 }]}>
          {prefs.autoDeleteDays ? t("settings.security.autoDelete.on", { count: prefs.autoDeleteDays }) : t("settings.security.autoDelete.off")}
        </Text>
        <Row testID="storage-delete-chats" label={t("storage.deleteChats")} onPress={askChats} danger chevron />
        <Row testID="storage-delete-all" label={t("storage.deleteEverything")} sub={t("wipe.row")} onPress={() => setWipeOpen(true)} danger chevron />
      </Section>
      <Sheet visible={confirmChats} onClose={() => setConfirmChats(false)} title={t("storage.deleteChats")}>
        <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("storage.deleteChats.explain")}</Text>
        {failed ? <Text testID="storage-delete-failed" accessibilityLiveRegion="polite" style={[type.bodySmall, { color: theme.danger }]}>{t("vault.error.unknown")}</Text> : null}
        <Button title={t("storage.deleteChats")} variant="danger" onPress={() => void deleteChats()} />
        <Button title={t("chats.cancel")} variant="link" onPress={() => setConfirmChats(false)} />
      </Sheet>
      <WipeSheet visible={wipeOpen} onClose={() => setWipeOpen(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({ note: { paddingTop: 16 } });
