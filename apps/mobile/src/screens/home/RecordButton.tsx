import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon, sealMark } from "@inborn/ui";
import { Seal } from "../../components/Seal";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";

/** The logo is the button: its ring around the microphone. */
export function RecordButton({ size, label, onPress }: { size: number; label: string; onPress: () => void }) {
  const theme = useTheme();
  const type = useType();
  return (
    <Pressable testID="record" accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={styles.button}>
      {({ pressed }) => (
        <>
          <View style={{ width: size, height: size, opacity: pressed ? 0.7 : 1 }}>
            <View style={[styles.disc, { borderRadius: size / 2, backgroundColor: theme.surface1 }]} />
            <Seal size={size} state="sealed" color={sealMark.ring} label="" testID="record-ring" />
            <View style={styles.glyph}>
              <Icon name="mic" size={Math.round(size * 0.32)} color={theme.text} />
            </View>
          </View>
          <Text style={[type.heading, { color: theme.text }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { alignItems: "center", gap: 10 },
  disc: { position: "absolute", top: 1, left: 1, right: 1, bottom: 1 },
  glyph: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
});
