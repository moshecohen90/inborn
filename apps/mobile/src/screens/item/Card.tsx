import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { radius } from "@inborn/ui";
import { shellStyles } from "../../components/shell/primitives";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";

interface Props {
  title?: string;
  /** One paragraph each; empty ones are left out. */
  lines?: (string | null | false | undefined)[];
  percent?: number;
  children?: ReactNode;
  testID?: string;
}

/** What the page has to say about itself, between its title and its text. */
export function Card({ title, lines = [], percent, children, testID }: Props) {
  const theme = useTheme();
  const type = useType();
  return (
    <View testID={testID} style={[shellStyles.card, { borderColor: theme.border, backgroundColor: theme.surface1 }]}>
      {title ? <Text style={[type.body, type.strong, { color: theme.text }]}>{title}</Text> : null}
      {percent !== undefined ? (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.track, { backgroundColor: theme.surface2 }]}>
          <View style={[styles.fill, { width: `${percent}%`, backgroundColor: theme.text2 }]} />
        </View>
      ) : null}
      {lines.map((line) =>
        line ? (
          <Text key={line} style={[type.bodySmall, { color: theme.text2 }]}>
            {line}
          </Text>
        ) : null,
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 4, borderRadius: radius.pill, overflow: "hidden" },
  fill: { height: 4 },
});
