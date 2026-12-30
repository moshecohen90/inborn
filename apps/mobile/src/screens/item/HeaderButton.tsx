import { Pressable, StyleSheet, View } from "react-native";
import { Icon, MIN_TOUCH, radius, type IconName } from "@inborn/ui";
import { useTheme } from "../../lib/theme";

export function HeaderButton({ icon, label, onPress, disabled = false, cta = false, testID }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; /** The one we want pressed: on the green disc. */ cta?: boolean; testID: string }) {
  const theme = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.button, disabled ? styles.off : null]}>
      <View style={cta ? [styles.disc, { backgroundColor: theme.ctaFill }] : null}>
        <Icon name={icon} size={cta ? 20 : 22} color={cta ? theme.ctaText : theme.text2} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: "center", justifyContent: "center" },
  disc: { width: 36, height: 36, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  off: { opacity: 0.35 },
});
