import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";

interface Props {
  /** Null where the words already stand right above. */
  text: ReactNode;
  /** The minute or the page. */
  place: string;
  /** Which item it is from, where several are on screen. */
  from?: string;
  /** The player is at it, or it is the one marked in the text. */
  active?: boolean;
  /** Never cut short: every word of it counts. */
  whole?: boolean;
  onPress: () => void;
  testID?: string;
}

/** The sentence something was taken from, word for word: a tap goes to it. */
export function Quote({ text, place, from, active, whole, onPress, testID }: Props) {
  const theme = useTheme();
  const type = useType();
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.quote, { borderLeftColor: active ? theme.accent : theme.border, backgroundColor: pressed ? theme.surface2 : "transparent" }]}>
      <View style={styles.head}>
        <Text style={[type.mono, { color: active ? theme.accent : theme.text3 }]}>{place}</Text>
        {from ? (
          <Text numberOfLines={1} style={[type.caption, styles.from, { color: theme.text3 }]}>
            {from}
          </Text>
        ) : null}
      </View>
      {text === null ? null : (
        <Text numberOfLines={whole ? undefined : 3} style={[type.bodySmall, { color: active ? theme.text : theme.text2 }]}>
          {text}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  quote: { borderLeftWidth: 2, paddingLeft: 12, paddingVertical: 4, gap: 2 },
  head: { flexDirection: "row", gap: 8, alignItems: "center" },
  from: { flex: 1 },
});
