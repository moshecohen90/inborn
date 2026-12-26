import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon, MIN_TOUCH, radius, type IconName } from "@inborn/ui";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";

interface Props {
  label: string;
  on?: boolean;
  /** Something to do, not something to show. */
  icon?: IconName;
  /** Read out instead of the label where the label is short for it. */
  hint?: string;
  /** A name somebody typed can be long; ours are not. */
  maxWidth?: number;
  onPress: () => void;
  testID: string;
}

/** One of several side by side: what is shown, or one more thing to do. */
export function Chip({ label, on = false, icon, hint, maxWidth, onPress, testID }: Props) {
  const theme = useTheme();
  const type = useType();
  const color = on ? theme.ctaText : icon ? theme.text : theme.text2;
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={hint} accessibilityState={{ selected: on }} onPress={onPress} style={[styles.touch, { maxWidth: maxWidth ?? "100%" }]}>
      <View style={[styles.chip, { backgroundColor: on ? theme.ctaFill : "transparent", borderColor: on ? theme.ctaFill : icon ? "transparent" : theme.border }, icon ? styles.action : null]}>
        {icon ? <Icon name={icon} size={16} color={color} /> : null}
        <Text numberOfLines={1} style={[type.bodySmall, styles.label, { color }]}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  touch: { minHeight: MIN_TOUCH, justifyContent: "center" },
  chip: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 14, borderWidth: 1, borderRadius: radius.chip },
  action: { paddingHorizontal: 8 },
  label: { flexShrink: 1 },
});
