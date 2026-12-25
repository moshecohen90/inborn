import { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Icon } from "@inborn/ui";
import type { Recording } from "@inborn/core";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";
import { SwipeRow } from "../chat/SwipeRow";

interface Props {
  row: Recording;
  meta: string;
  onOpen: (id: string) => void;
  onMenu: (id: string) => void;
  onDelete: (id: string) => void;
}

export const ItemRow = memo(function ItemRow({ row, meta, onOpen, onMenu, onDelete }: Props) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const menu = () => onMenu(row.id);
  return (
    <SwipeRow actions={[{ key: "delete", testID: `swipe-delete-${row.id}`, label: t("chats.delete"), color: theme.danger, onPress: () => onDelete(row.id) }]}>
      <Pressable
        testID={`item-${row.id}`}
        accessibilityRole="button"
        accessibilityActions={[{ name: "longpress", label: t("chats.more") }]}
        onAccessibilityAction={menu}
        onPress={() => onOpen(row.id)}
        onLongPress={menu}
        style={({ pressed }) => [styles.row, { borderBottomColor: theme.border, backgroundColor: pressed ? theme.surface1 : theme.bg }]}
      >
        <View style={styles.text}>
          <Text numberOfLines={1} style={[type.body, { color: theme.text }]}>
            {row.title}
          </Text>
          <Text numberOfLines={1} style={[type.mono, { color: theme.text3 }]}>
            {meta}
          </Text>
        </View>
        <Icon name="chevronRight" size={18} color={theme.text3} />
      </Pressable>
    </SwipeRow>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  text: { flex: 1, gap: 2 },
});
