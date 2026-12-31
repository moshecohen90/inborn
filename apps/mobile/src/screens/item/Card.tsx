import type { ReactNode } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { radius } from "@inborn/ui";
import { isCjk, shellStyles } from "../../components/shell/primitives";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";

interface Props {
  title?: string;
  /** One paragraph each; empty ones are left out. */
  lines?: (string | null | false | undefined)[];
  percent?: number;
  /** A mark at the start; the title and the lines stand beside it. */
  lead?: ReactNode;
  /** At the end of the title's line. */
  end?: ReactNode;
  /** A running count, before the lines. */
  progress?: string;
  /** The title in the size of the text under it, for a card among other things. */
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  testID?: string;
}

/** What the page has to say about itself, between its title and its text. */
export function Card({ title, lines = [], percent, lead, end, progress, small, style, children, testID }: Props) {
  const theme = useTheme();
  const type = useType();
  const { i18n } = useTranslation();
  const words = (
    <>
      {title ? <Text style={[small ? type.bodySmall : type.body, type.strong, end ? styles.grow : null, { color: theme.text }]}>{title}</Text> : null}
      {percent !== undefined ? (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.track, { backgroundColor: theme.surface2 }]}>
          <View style={[styles.fill, { width: `${percent}%`, backgroundColor: theme.text2 }]} />
        </View>
      ) : null}
      {progress ? <Text style={[isCjk(i18n.language) ? type.caption : type.mono, styles.tabular, { color: theme.accent }]}>{progress}</Text> : null}
      {lines.map((line) =>
        line ? (
          <Text key={line} style={[type.bodySmall, { color: theme.text2 }]}>
            {line}
          </Text>
        ) : null,
      )}
    </>
  );
  return (
    <View testID={testID} style={[shellStyles.card, { borderColor: theme.border, backgroundColor: theme.surface1 }, style]}>
      {lead ? (
        <View style={styles.beside}>
          {lead}
          <View style={styles.words}>{words}</View>
          {end}
        </View>
      ) : (
        words
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 4, borderRadius: radius.pill, overflow: "hidden" },
  fill: { height: 4 },
  beside: { flexDirection: "row", alignItems: "center", gap: 14 },
  words: { flex: 1, gap: 2 },
  grow: { flexShrink: 1 },
  tabular: { fontVariant: ["tabular-nums"] },
});
