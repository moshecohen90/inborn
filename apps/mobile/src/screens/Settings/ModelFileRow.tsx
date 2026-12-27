import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { formatModelBytes } from "@inborn/core";
import { MIN_TOUCH, radius } from "@inborn/ui";
import { Button } from "../../components/shell/primitives";
import { Sheet } from "../../components/shell/Sheet";
import { useLargeText } from "../../lib/theme";
import { useTheme } from "../../services/theme";
import { font, useType } from "../../services/type";

export interface FileAction {
  testID: string;
  label: string;
  onPress: () => void;
}

export interface ModelFileRowProps {
  id: string;
  name: string;
  /** What the file does for the reader, in one sentence. */
  purpose?: string;
  /** Size and state: "1.21 GB · In use", "43% · 520 MB of 1.21 GB". */
  status: string;
  tone?: "plain" | "good" | "bad";
  notes?: { testID: string; text: string }[];
  percent?: number;
  actions: FileAction[];
}

/** One file on the Storage screen: what it does, its size, and what can be done with it. */
export function ModelFileRow({ id, name, purpose, status, tone = "plain", notes = [], percent, actions }: ModelFileRowProps) {
  const { theme } = useTheme();
  const stacked = useLargeText();
  const color = { plain: theme.text3, good: theme.text, bad: theme.danger }[tone];
  return (
    <View testID={`model-file-${id}`} style={[styles.row, stacked ? styles.stacked : null, { backgroundColor: theme.surface1, borderColor: theme.border }]}>
      <View style={stacked ? styles.lines : styles.body}>
        <Text style={[styles.name, { color: theme.text }]}>{name}</Text>
        {purpose ? <Text style={[styles.purpose, { color: theme.text2 }]}>{purpose}</Text> : null}
        <Text testID={`model-status-${id}`} style={[styles.mono, { color }]}>
          {status}
        </Text>
        {notes.map((n) => (
          <Text key={n.testID} testID={n.testID} style={[styles.purpose, { color: theme.text }]}>
            {n.text}
          </Text>
        ))}
        {percent === undefined ? null : (
          <View style={[styles.bar, { backgroundColor: theme.well }]}>
            <View style={[styles.fill, { backgroundColor: theme.accent, width: `${percent}%` }]} />
          </View>
        )}
      </View>
      {actions.length ? (
        <View style={styles.actions}>
          {actions.map((a) => (
            <Pressable key={a.testID} testID={a.testID} accessibilityRole="button" onPress={a.onPress} style={[styles.action, { borderColor: theme.border, backgroundColor: theme.surface2 }]}>
              <Text style={[styles.actionText, { color: theme.text }]}>{a.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export interface FileToRemove {
  name: string;
  bytes: number;
  remove: () => void;
}

export function RemoveFileSheet({ file, onClose }: { file: FileToRemove | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const type = useType();
  return (
    <Sheet visible={file !== null} onClose={onClose} title={file?.name} testID="model-remove">
      <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("storage.models.remove.confirm", { size: formatModelBytes(file?.bytes ?? 0) })}</Text>
      <Button
        testID="model-remove-go"
        title={t("vault.remove")}
        variant="danger"
        onPress={() => {
          onClose();
          file?.remove();
        }}
      />
      <Button title={t("vault.cancel")} variant="link" onPress={onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: radius.card, borderWidth: 1, marginBottom: 8 },
  stacked: { flexDirection: "column", alignItems: "stretch" },
  body: { flex: 1, gap: 3 },
  lines: { gap: 3 },
  name: { ...font("sans", "600"), fontSize: 16 },
  purpose: { ...font("sans"), fontSize: 13, lineHeight: 18 },
  mono: { ...font("mono"), fontSize: 11, letterSpacing: 0.4 },
  bar: { height: 3, borderRadius: 2, marginTop: 4, overflow: "hidden" },
  fill: { height: 3 },
  actions: { gap: 6 },
  action: { minHeight: MIN_TOUCH, paddingHorizontal: 12, borderRadius: radius.control, borderWidth: 1, justifyContent: "center", alignItems: "center" },
  actionText: { ...font("sans", "500"), fontSize: 13 },
});
