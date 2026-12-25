import { Pressable, StyleSheet, Text } from "react-native";
import { Icon, radius, type IconName } from "@inborn/ui";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";

/** One of several side by side: what is shown, or one more thing to do. */
export function Chip({ label, on = false, icon, onPress, testID }: { label: string; on?: boolean; icon?: IconName; onPress: () => void; testID: string }) {
  const theme = useTheme();
  const type = useType();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ selected: on }} hitSlop={{ top: 6, bottom: 6 }} onPress={onPress} style={[styles.chip, { backgroundColor: on ? theme.surface2 : "transparent", borderColor: on ? theme.text2 : theme.border }]}>
      {icon ? <Icon name={icon} size={14} color={theme.text2} /> : null}
      <Text numberOfLines={1} style={[type.bodySmall, { color: on ? theme.text : theme.text2 }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { minHeight: 34, maxWidth: 220, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 14, borderWidth: 1, borderRadius: radius.chip },
});
