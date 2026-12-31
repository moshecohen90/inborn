import { useState } from "react";
import { AccessibilityInfo, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Icon, MIN_TOUCH, radius, type IconName } from "@inborn/ui";
import { copyPublic } from "../lib/clipboard";
import { deviceClass } from "../device/signals";
import { deviceNoun } from "../lib/deviceNoun";
import { offlineKey } from "../lib/offlineWording";
import { strongParts } from "../lib/strongParts";
import { useTheme } from "../lib/theme";
import { useType } from "../services/type";
import { Actions, Button, shellStyles } from "./shell/primitives";
import { Sheet } from "./shell/Sheet";

/** Three ways to check us that do not go through our own word. In the opening nobody is sent away into a test. */
export function ProofRows({ modelHere, opening = false }: { modelHere: boolean; opening?: boolean }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const [sheet, setSheet] = useState(false);
  const [copied, setCopied] = useState(false);
  const device = deviceNoun();
  const phone = Platform.OS !== "web";
  const own = Platform.OS === "android" ? "permission" : phone ? "report" : deviceClass() === "browser" ? "browser" : "computer";
  const test = modelHere && !opening;
  const copy = () => {
    void copyPublic(t("proof.code.question")).then(() => {
      setCopied(true);
      AccessibilityInfo.announceForAccessibility(t("proof.row.code.done"));
    });
  };
  return (
    <View style={[shellStyles.card, styles.card, { borderColor: theme.border, backgroundColor: theme.surface1 }]}>
      <ProofRow testID="proof-row-own" icon={own === "permission" ? "wifiOff" : "search"} title={t(`proof.row.${own}`, { device })} line={t(`proof.row.${own}.sub`)} end={phone ? "chevronRight" : undefined} onPress={phone ? () => setSheet(true) : undefined} />
      <ProofRow testID="proof-airplane" divided icon="plane" title={t(offlineKey("proof.row.airplane"))} line={t(test ? "proof.row.airplane.now" : "proof.row.airplane.later")} end={test ? "chevronRight" : undefined} onPress={test ? () => router.push("/proof/airplane") : undefined} />
      <ProofRow testID="proof-code" divided icon="code" title={t("proof.row.code")} line={t(copied ? "proof.row.code.done" : "proof.row.code.sub")} done={copied} end={copied ? "check" : "copy"} onPress={copy} />
      {phone ? <OwnSheet visible={sheet} onClose={() => setSheet(false)} /> : null}
    </View>
  );
}

interface RowProps {
  icon: IconName;
  title: string;
  line: string;
  end?: IconName;
  done?: boolean;
  divided?: boolean;
  onPress?: () => void;
  testID: string;
}

function ProofRow({ icon, title, line, end, done = false, divided = false, onPress, testID }: RowProps) {
  const theme = useTheme();
  const type = useType();
  return (
    <Pressable testID={testID} disabled={!onPress} accessible accessibilityRole={onPress ? "button" : undefined} accessibilityLabel={`${title}. ${line}`} onPress={onPress} style={({ pressed }) => [styles.row, divided ? { borderTopWidth: 1, borderTopColor: theme.border } : null, pressed ? { backgroundColor: theme.surface2 } : null]}>
      <View style={[styles.tile, { backgroundColor: theme.ctaTint }]}>
        <Icon name={icon} size={20} color={theme.sealed} />
      </View>
      <View style={styles.words}>
        <Text style={[type.body, type.strong, styles.title, { color: theme.text }]}>{title}</Text>
        <Text style={[type.bodySmall, done ? type.strong : null, { color: done ? theme.sealed : theme.text2 }]}>{line}</Text>
      </View>
      {end ? (
        <View style={styles.end}>
          <Icon name={end} size={20} color={theme.sealed} />
        </View>
      ) : null}
    </Pressable>
  );
}

/** Where the phone itself says it: two steps in the phone's own words. */
function OwnSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const [closed, setClosed] = useState(false);
  const android = Platform.OS === "android";
  const key = android ? "proof.permission" : "proof.report";
  const device = deviceNoun();
  return (
    <Sheet testID="proof-own-sheet" visible={visible} onClose={onClose} title={t(`${key}.title`, { device })}>
      <View style={styles.sheet}>
        {closed ? (
          <Text style={[type.body, { color: theme.text }]}>{t("proof.verify.android")}</Text>
        ) : (
          <>
            {[1, 2].map((n) => (
              <View key={n} style={styles.step}>
                <View style={[styles.number, { backgroundColor: theme.ctaTint }]}>
                  <Text allowFontScaling={false} style={[type.bodySmall, type.strong, { color: theme.sealed }]}>
                    {n}
                  </Text>
                </View>
                <Text style={[type.body, styles.words, { color: theme.text }]}>
                  {strongParts(t(`${key}.step${n}`)).map((p) =>
                    p.strong ? (
                      <Text key={p.text} style={type.strong}>
                        {p.text}
                      </Text>
                    ) : (
                      p.text
                    ),
                  )}
                </Text>
              </View>
            ))}
            <Text style={[type.bodySmall, { color: theme.text2 }]}>{t(`${key}.note`, { device })}</Text>
          </>
        )}
        <Actions>
          {!android ? <Button testID="proof-own-done" title={t("proof.report.done")} onPress={onClose} /> : closed ? null : <Button testID="proof-own-open" title={t("proof.permission.open")} onPress={() => void Linking.openSettings().catch(() => setClosed(true))} />}
          {android ? <Button testID="proof-own-later" variant="link" title={t("opening.notNow")} onPress={onClose} /> : null}
        </Actions>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, gap: 0, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingTop: 10, paddingBottom: 10, paddingLeft: 12, paddingRight: 6 },
  tile: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  words: { flex: 1 },
  title: { lineHeight: 22 },
  end: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: "center", justifyContent: "center" },
  sheet: { gap: 16 },
  step: { flexDirection: "row", gap: 12 },
  number: { width: 24, height: 24, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
});
