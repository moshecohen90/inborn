import { useEffect, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { formatBytes } from "@inborn/core";
import { Icon, MIN_TOUCH, radius } from "@inborn/ui";
import { useDocuments } from "../../documents/hooks";
import { deviceNoun } from "../../lib/deviceNoun";
import { nameLine } from "../../lib/fileNames";
import { hasPanel } from "../../lib/layout";
import { openSidePanel } from "../../lib/sidePanel";
import { useTheme } from "../../lib/theme";
import { useLayoutMode } from "../../lib/useLayout";
import { useType } from "../../services/type";
import { MonoLabel } from "../shell/primitives";
import { Tile } from "../shell/Tile";

const LAST = 3;

/** An empty chat on a computer is its home: the question field in the middle, the ways in under it, and the last documents. */
export function ChatStart({ composer, model, onOpenFile, onAddPhoto, onShown }: { composer: ReactNode; model: ReactNode; onOpenFile: () => void; onAddPhoto?: () => void; onShown: () => void }) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const router = useRouter();
  const mode = useLayoutMode();
  const last = useDocuments().state.documents.slice(0, LAST);
  useEffect(onShown, []);
  return (
    <View testID="chat-start" style={styles.root}>
      <Text testID="empty-headline" accessibilityRole="header" style={[type.headline, styles.headline, { color: theme.text }]}>
        {t("home.headline")} <Text style={{ color: theme.sealed }}>{t("home.stays", { device: deviceNoun() })}</Text>
      </Text>
      {composer}
      {model}
      <View style={styles.tiles}>
        <Tile testID="start-file" icon="file" label={t("home.openFile")} onPress={onOpenFile} />
        {onAddPhoto ? <Tile testID="start-photo" icon="camera" label={t("home.addPhoto")} onPress={onAddPhoto} /> : null}
      </View>
      {last.length ? (
        <View style={styles.documents}>
          <MonoLabel>{t("documents.title")}</MonoLabel>
          {last.map((d) => (
            <Pressable
              key={d.id}
              testID={`start-document-${d.id}`}
              accessibilityRole="button"
              onPress={() => (hasPanel(mode) ? openSidePanel({ kind: "documents" }) : router.push("/documents"))}
              style={({ pressed }) => [styles.document, { backgroundColor: pressed ? theme.surface2 : "transparent" }]}
            >
              <Icon name="file" size={18} color={theme.text2} />
              <Text numberOfLines={1} style={[type.bodySmall, styles.name, { color: theme.text }, nameLine(d.name)]}>
                {d.name}
              </Text>
              <Text style={[type.mono, { color: theme.text3 }]}>{formatBytes(d.bytes)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: "100%", gap: 24, paddingTop: 72 },
  headline: { textAlign: "center" },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 12 },
  documents: { gap: 4, paddingHorizontal: 12 },
  document: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: MIN_TOUCH, paddingHorizontal: 8, borderRadius: radius.control },
  name: { flex: 1 },
});
