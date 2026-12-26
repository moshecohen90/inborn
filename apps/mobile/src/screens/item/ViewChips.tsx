import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { FormId } from "@inborn/core";
import { Chip } from "../../components/shell/Chip";

/** What an item can be shown as: a document made of it, its own clean text or notes, or every word as it was said. */
export type ItemView = FormId | "base" | "text";

interface Props {
  views: readonly { id: ItemView; label: string }[];
  shown: ItemView;
  onShow: (view: ItemView) => void;
  /** Left out when there is nothing more to make of it. */
  onMore?: () => void;
}

/** One row for all of them; the last one makes another document. It wraps: a view past the edge of a phone would not be found. */
export function ViewChips({ views, shown, onShow, onMore }: Props) {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      {views.map((v) => (
        <Chip key={v.id} testID={`doc-${v.id}`} label={v.label} on={v.id === shown} onPress={() => onShow(v.id)} />
      ))}
      {onMore ? <Chip testID="doc-more" icon="plus" label={t("item.document")} hint={t("form.make")} onPress={onMore} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", columnGap: 8 },
});
