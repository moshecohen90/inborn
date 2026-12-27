import { Pressable, StyleSheet, Text, View } from "react-native";
import { MIN_TOUCH, radius } from "@inborn/ui";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";

interface Props {
  label: string;
  on?: boolean;
  /** A name somebody typed can be long; ours are not. */
  maxWidth?: number;
  onPress: () => void;
  testID: string;
}

/** One of several side by side. */
export function Chip({ label, on = false, maxWidth, onPress, testID }: Props) {
  const theme = useTheme();
  const type = useType();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={[styles.touch, { maxWidth: maxWidth ?? "100%" }]}>
      <View style={[styles.chip, { backgroundColor: on ? theme.ctaFill : "transparent", borderColor: on ? theme.ctaFill : theme.border }]}>
        <Text numberOfLines={1} style={[type.bodySmall, { color: on ? theme.ctaText : theme.text2 }]}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  touch: { minHeight: MIN_TOUCH, justifyContent: "center" },
  chip: { minHeight: 36, justifyContent: "center", paddingHorizontal: 12, borderWidth: 1, borderRadius: radius.chip },
});
