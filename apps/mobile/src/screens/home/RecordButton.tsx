import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { useTranslation } from "react-i18next";
import { Icon, sealMark } from "@inborn/ui";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";

const OPEN = 0.2;
const CLASP = (sealMark.claspFrom + sealMark.claspTo) / 2;

/** The seal before it closes: the brand's own ring, open, waiting for what will be kept inside it. */
export function RecordButton({ size, onPress }: { size: number; onPress: () => void }) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const stroke = Math.max(2, Math.round(size * sealMark.stroke));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <Pressable testID="record" accessibilityRole="button" accessibilityLabel={t("home.record")} onPress={onPress} hitSlop={8} style={styles.button}>
      {({ pressed }) => (
        <>
          <View style={{ width: size, height: size, opacity: pressed ? 0.7 : 1 }}>
            <Svg width={size} height={size}>
              <Circle cx={size / 2} cy={size / 2} r={r - stroke / 2} fill={theme.surface1} />
              <Circle
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={theme.text}
                strokeWidth={stroke}
                strokeLinecap="round"
                strokeDasharray={`${c} ${c}`}
                strokeDashoffset={c * OPEN}
                transform={`rotate(${CLASP + OPEN * 180} ${size / 2} ${size / 2})`}
              />
            </Svg>
            <View style={styles.glyph}>
              <Icon name="mic" size={Math.round(size * 0.32)} color={theme.text} />
            </View>
          </View>
          <Text style={[type.heading, { color: theme.text }]}>{t("home.record")}</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { alignItems: "center", gap: 10 },
  glyph: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
});
