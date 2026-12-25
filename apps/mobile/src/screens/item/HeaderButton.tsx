import { Pressable, StyleSheet } from "react-native";
import { Icon, MIN_TOUCH, type IconName } from "@inborn/ui";
import { useTheme } from "../../lib/theme";

export function HeaderButton({ icon, label, onPress, disabled = false, testID }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; testID: string }) {
  const theme = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.button, disabled ? styles.off : null]}>
      <Icon name={icon} size={22} color={theme.text2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: "center", justifyContent: "center" },
  off: { opacity: 0.35 },
});
