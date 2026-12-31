import { Pressable, StyleSheet } from "react-native";
import { Icon, MIN_TOUCH, type IconName } from "@inborn/ui";
import { useTheme } from "../lib/theme";

/** An action of a bar, told by its icon; its words are for a screen reader. */
export function IconButton({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID: string }) {
  const theme = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.button, pressed ? styles.pressed : null]}>
      <Icon name={icon} size={22} color={theme.text2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.6 },
});
