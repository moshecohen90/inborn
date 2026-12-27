import { Pressable, StyleSheet, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { radius } from "@inborn/ui";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";

/** Stands under a statement the reader has to compare with what was said. */
export function CheckTag({ id, onPress }: { id: string; onPress: () => void }) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  return (
    <Pressable testID={`check-${id}`} accessibilityRole="button" hitSlop={12} onPress={onPress} style={[styles.tag, { borderColor: theme.accent }]}>
      <Text style={[type.caption, { color: theme.accent }]}>{t("item.form.check")}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tag: { alignSelf: "flex-start", borderWidth: 1, borderRadius: radius.tag, paddingHorizontal: 6, paddingVertical: 1 },
});
