import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "@inborn/ui";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";

/** Looks like the field one types into, and opens the place where that is done. */
export function AskField({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) {
  const theme = useTheme();
  const type = useType();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.field, { borderColor: theme.sealed, backgroundColor: pressed ? theme.surface2 : theme.surface1 }]}>
      <Text style={[type.body, styles.label, { color: theme.text2 }]}>{label}</Text>
      <View style={[styles.send, { backgroundColor: theme.ctaFill }]}>
        <Icon name="arrowUp" size={20} color={theme.ctaText} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingLeft: 16, paddingRight: 6, borderWidth: 1.5, borderRadius: 14 },
  label: { flex: 1, paddingVertical: 8 },
  send: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", marginRight: 4 },
});
