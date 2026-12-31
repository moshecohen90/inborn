import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon, type IconName } from "@inborn/ui";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";

/** One of a few answers to a question, chosen by a tap anywhere on it. */
export function PickRow({ icon, title, line, on, onPress, testID }: { icon: IconName; title: string; line: string; on: boolean; onPress: () => void; testID: string }) {
  const theme = useTheme();
  const type = useType();
  return (
    <Pressable testID={testID} accessible accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${title}. ${line}`} onPress={onPress} style={[styles.row, { backgroundColor: on ? theme.ctaTint : theme.surface1, borderColor: on ? theme.sealed : theme.border }]}>
      <View style={[styles.tile, { backgroundColor: on ? theme.ctaFill : theme.ctaTint }]}>
        <Icon name={icon} size={20} color={on ? theme.ctaText : theme.sealed} />
      </View>
      <View style={styles.words}>
        <Text style={[type.body, type.strong, styles.title, { color: theme.text }]}>{title}</Text>
        <Text style={[type.bodySmall, { color: theme.text2 }]}>{line}</Text>
      </View>
      <View style={styles.mark}>{on ? <Icon name="check" size={22} color={theme.sealed} /> : null}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 68, paddingVertical: 10, paddingHorizontal: 14, borderWidth: 1, borderRadius: 14 },
  tile: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  words: { flex: 1 },
  title: { lineHeight: 22 },
  mark: { width: 22, height: 22 },
});
