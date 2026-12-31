import { Pressable, StyleSheet, Text } from "react-native";
import { Icon, radius, type IconName } from "@inborn/ui";
import { useLargeText, useTheme } from "../../lib/theme";
import { useWide } from "../../lib/useLayout";
import { font, useType } from "../../services/type";

/** One way in, as a card: two in a row on a phone, all in one row on a wide window, one under the other for large text. Its parent is a wrapping row. */
export function Tile({ icon, label, onPress, disabled, testID }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; testID: string }) {
  const theme = useTheme();
  const type = useType();
  const large = useLargeText();
  const wide = useWide();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, large ? styles.alone : wide ? styles.inRow : null, { borderColor: theme.border, backgroundColor: pressed ? theme.surface2 : theme.surface1, opacity: disabled ? 0.4 : 1 }]}
    >
      <Icon name={icon} size={20} color={theme.sealed} />
      <Text style={[type.bodySmall, font("sans", "500"), styles.label, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { flexGrow: 1, flexBasis: "45%", minHeight: 56, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 14, borderWidth: 1, borderRadius: radius.card },
  alone: { flexBasis: "100%" },
  inRow: { flexBasis: "20%" },
  label: { flex: 1 },
});
