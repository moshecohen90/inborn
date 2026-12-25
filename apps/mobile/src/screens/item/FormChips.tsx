import { ScrollView, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import type { FormId } from "@inborn/core";
import { Chip } from "../../components/shell/Chip";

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
      {onMore ? <Chip testID="doc-more" icon="plus" label={t("form.make")} onPress={onMore} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8 },
});
