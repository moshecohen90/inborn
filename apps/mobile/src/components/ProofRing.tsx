import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { deviceNoun } from "../lib/deviceNoun";
import { useTheme } from "../lib/theme";
import { meterKind } from "../proof/meterSource";
import type { Reading } from "../proof/reading";
import { ringFace } from "../proof/ringFace";
import { font, useType } from "../services/type";
import { Seal } from "./Seal";
import { isCjk } from "./shell/primitives";

/** The number inside keeps its size when the phone's text grows: the ring does not. */
const numberSize = (value: string) => (value.length <= 3 ? { fontSize: 32, lineHeight: 38 } : value.length <= 6 ? { fontSize: 22, lineHeight: 28 } : { fontSize: 17, lineHeight: 24 });

/** The ring with the live count inside it, and what was counted under it. */
export function ProofRing({ size, reading, opening = false, testID }: { size: number; reading: Reading; opening?: boolean; testID?: string }) {
  const theme = useTheme();
  const type = useType();
  const { t, i18n } = useTranslation();
  const face = ringFace(meterKind() === "counter", reading, opening);
  const device = deviceNoun();
  const name = t(face.name, { device });
  const since = face.since ? t(face.since) : null;
  const why = face.why ? t(face.why) : null;
  const color = face.tone === "text" ? theme.text : face.tone === "danger" ? theme.danger : theme.sealed;
  return (
    <View testID={testID} accessible accessibilityLabel={[face.value ? `${name}: ${face.value}` : name, since?.replace(" · ", ", "), why].filter(Boolean).join(", ")} style={styles.root}>
      <View style={[styles.ring, { width: size, height: size }]}>
        <Seal size={size} label="" state={face.ring} haptics={false} />
        {face.value ? (
          <View pointerEvents="none" style={styles.middle}>
            <Text testID="proof-meter" allowFontScaling={false} style={[font("mono", "500"), styles.number, numberSize(face.value), { color }]}>
              {face.value}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={styles.words}>
        <Text style={[type.heading, styles.centre, { color: face.ring === "unsealed" ? theme.danger : theme.text }]}>{name}</Text>
        {since ? <Text style={[isCjk(i18n.language) ? type.caption : type.mono, styles.centre, { color: theme.text2 }]}>{since}</Text> : null}
        {why ? <Text style={[type.bodySmall, styles.centre, { color: theme.text2 }]}>{why}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: "center", gap: 10 },
  ring: { alignItems: "center", justifyContent: "center" },
  middle: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, alignItems: "center", justifyContent: "center" },
  number: { fontVariant: ["tabular-nums"] },
  words: { alignItems: "center", gap: 2 },
  centre: { textAlign: "center" },
});
