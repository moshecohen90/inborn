import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";
import { shape } from "../chat/styles";
import { Button } from "./primitives";

/** One line of text with Save and Cancel, for a sheet: a title, a sentence that was heard wrong. */
export function RenameField({ value, label, multiline, onSave, onCancel, testID }: { value: string; label?: string; multiline?: boolean; onSave: (text: string) => void; onCancel: () => void; testID: string }) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const [text, setText] = useState(value);
  const save = () => text.trim() && onSave(text.trim());
  return (
    <>
      <TextInput
        testID={testID}
        autoFocus
        multiline={multiline}
        value={text}
        placeholder={label}
        placeholderTextColor={theme.text3}
        accessibilityLabel={label}
        onChangeText={setText}
        onSubmitEditing={multiline ? undefined : save}
        style={[shape.field, type.body, multiline ? styles.tall : null, { backgroundColor: theme.well, borderColor: theme.border, color: theme.text }]}
      />
      <View style={styles.actions}>
        <Button variant="secondary" title={t("chats.cancel")} onPress={onCancel} style={styles.action} />
        <Button testID={`${testID}-save`} title={t("chats.save")} disabled={!text.trim()} onPress={save} style={styles.action} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  tall: { minHeight: 96, maxHeight: 220, textAlignVertical: "top" },
  actions: { flexDirection: "row", gap: 8 },
  action: { flex: 1 },
});
