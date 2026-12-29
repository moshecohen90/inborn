import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { MIN_TOUCH, sealMark } from "@inborn/ui";
import { Seal } from "../../components/Seal";
import { useTheme } from "../../lib/theme";
import { useContentMaxWidth } from "../../lib/useLayout";
import { useType } from "../../services/type";

/** The mark and the name, with what can be done from here at the end. */
export function TopBar({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const type = useType();
  return (
    <View style={[styles.bar, { maxWidth: useContentMaxWidth() }]}>
      <View style={styles.brand}>
        <Seal size={24} state="sealed" color={sealMark.ring} label="Inborn" />
        <Text style={[type.heading, { color: theme.text }]}>Inborn</Text>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { width: "100%", alignSelf: "center", flexDirection: "row", alignItems: "center", minHeight: MIN_TOUCH, paddingLeft: 16, paddingRight: 6 },
  brand: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
});
