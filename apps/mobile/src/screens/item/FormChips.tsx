import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { useTranslation } from "react-i18next";
import type { FormId } from "@inborn/core";
import { Icon, radius } from "@inborn/ui";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";

interface Props {
  /** What the item is without a form: its clean text or its notes. */
  base: string;
  forms: readonly FormId[];
  shown: FormId | null;
  onShow: (form: FormId | null) => void;
  /** Left out when there is nothing more to make of it. */
  onMore?: () => void;
}

/** The documents made of one item, side by side; the last one makes another. */
export function FormChips({ base, forms, shown, onShow, onMore }: Props) {
  const { t } = useTranslation();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.row}>
      {forms.length ? <Chip testID="doc-base" label={base} on={shown === null} onPress={() => onShow(null)} /> : null}
      {forms.map((f) => (
        <Chip key={f} testID={`doc-${f}`} label={t(`form.${f}`)} on={shown === f} onPress={() => onShow(f)} />
      ))}
      {onMore ? <Chip testID="doc-more" label={t("form.make")} more on={false} onPress={onMore} /> : null}
    </ScrollView>
  );
}

function Chip({ label, on, more, onPress, testID }: { label: string; on: boolean; more?: boolean; onPress: () => void; testID: string }) {
  const theme = useTheme();
  const type = useType();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ selected: on }} hitSlop={{ top: 6, bottom: 6 }} onPress={onPress} style={[styles.chip, { backgroundColor: on ? theme.surface2 : "transparent", borderColor: on ? theme.text2 : theme.border }]}>
      {more ? <Icon name="plus" size={14} color={theme.text2} /> : null}
      <Text style={[type.bodySmall, { color: on ? theme.text : theme.text2 }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8 },
  chip: { minHeight: 34, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 14, borderWidth: 1, borderRadius: radius.chip },
});
