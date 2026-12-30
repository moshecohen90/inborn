import { Pressable, StyleSheet, Text } from "react-native";
import { Icon } from "@inborn/ui";
import { PremiumTag } from "../../components/shell/PremiumTag";
import { useTheme } from "../../lib/theme";
import { openPaywall, useEntitlement } from "../../licence";
import { useWriter } from "../../recordings/useWriter";
import { useType } from "../../services/type";

/** One question to many items at once: the way in, or to what opens it. Not on a phone that cannot answer. */
export function AskRow({ label, onAsk, testID }: { label: string; onAsk: () => void; testID: string }) {
  const theme = useTheme();
  const type = useType();
  const { can } = useEntitlement();
  const all = can("askEverything");
  if (useWriter().kind === "none") return null;
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={() => (all ? onAsk() : openPaywall("askEverything"))} style={({ pressed }) => [styles.row, { backgroundColor: pressed ? theme.surface1 : theme.bg, borderBottomColor: theme.border }]}>
      <Icon name="message" size={20} color={theme.text2} />
      <Text style={[type.body, styles.label, { color: theme.text }]}>{label}</Text>
      {all ? <Icon name="chevronRight" size={18} color={theme.text3} /> : <PremiumTag />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth },
  label: { flex: 1 },
});
