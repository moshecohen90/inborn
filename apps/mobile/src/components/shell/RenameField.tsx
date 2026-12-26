import { useContext, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "../../lib/theme";
import { SheetDrafts } from "../../lib/modalGuard";
import { useSaving } from "../../lib/saving";
import { useType } from "../../services/type";
import { shape } from "../chat/styles";
import { NotSaved } from "./NotSaved";
import { Button } from "./primitives";

/** One line of text with Save and Cancel, for a sheet: a title, a sentence that was heard wrong. `onSave` closes it once the text is written. */
export function RenameField({ value, label, multiline, onSave, onCancel, testID }: { value: string; label?: string; multiline?: boolean; onSave: (text: string) => unknown; onCancel: () => void; testID: string }) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const drafts = useContext(SheetDrafts);
  const draft = `${testID} ${value}`;
  const [text, setText] = useState(() => drafts?.get(draft) ?? value);
  const change = (next: string) => {
    drafts?.set(draft, next);
    setText(next);
  };
  const cancel = () => {
    drafts?.delete(draft);
    onCancel();
  };
  const { failed, save } = useSaving();
  const submit = () => void (text.trim() && save(() => onSave(text.trim())));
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
        onChangeText={change}
        onSubmitEditing={multiline ? undefined : submit}
        style={[shape.field, type.body, multiline ? styles.tall : null, { backgroundColor: theme.well, borderColor: theme.border, color: theme.text }]}
      />
      <NotSaved shown={failed} />
      <View style={styles.actions}>
        <Button variant="secondary" title={t("chats.cancel")} onPress={cancel} style={styles.action} />
        <Button testID={`${testID}-save`} title={t("chats.save")} disabled={!text.trim()} onPress={submit} style={styles.action} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  tall: { minHeight: 96, maxHeight: 220, textAlignVertical: "top" },
  actions: { flexDirection: "row", gap: 8 },
  action: { flex: 1 },
});
