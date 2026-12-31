import { useEffect } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { formatBytes } from "@inborn/core";
import { Icon, MIN_TOUCH } from "@inborn/ui";
import { deviceNoun } from "../lib/deviceNoun";
import { useTheme } from "../lib/theme";
import { meterKind } from "../proof/meterSource";
import { sentForm } from "../proof/sentForm";
import { useType } from "../services/type";
import { Seal } from "./Seal";

interface Props {
  /** Bytes that left while this answer was written. Null = could not be read; undefined = an answer nobody counted, which has no line. */
  sent: number | null | undefined;
  /** The answer is still being written, so the count is still running. */
  live: boolean;
  /** The last answer on the screen; the ones above it are drawn quietly. */
  newest: boolean;
  /** A download the person asked for is running. */
  downloading: boolean;
  onOpen: () => void;
  /** The answer above reads right to left. */
  end?: boolean;
}

/** What left the device while this answer was written, and the way to the proof. Only a phone that counts the app's bytes shows a number. */
export function SentLine({ sent, live, newest, downloading, onOpen, end = false }: Props) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const form = sentForm(meterKind() === "counter", sent, live, newest && downloading);
  const leaked = form?.ring === "unsealed" && newest;
  const warning = t("sent.notZero");
  useEffect(() => {
    if (leaked) AccessibilityInfo.announceForAccessibility(warning);
  }, [leaked, warning]);
  if (!form) return null;
  const value = sent ? formatBytes(sent) : formatBytes(0);
  const whole = t(form.key, { device: deviceNoun(), sent: value });
  const said = live && form.key === "sent.done.download" ? (whole.split("\n")[1] ?? whole) : whole;
  const at = form.counted ? said.indexOf(value) : -1;
  const broken = form.ring === "unsealed";
  const filled = newest && form.counted && !broken;
  return (
    <Pressable testID="sent-line" accessibilityRole="button" accessibilityLabel={`${said.replace(" · ", ", ").replace("\n", ". ")}. ${t("proof.title")}`} onPress={onOpen} style={[styles.target, end ? styles.targetEnd : null]}>
      <View style={[styles.line, end ? styles.lineEnd : null, filled || broken ? styles.boxed : null, filled ? { backgroundColor: theme.ctaTint } : null, broken ? { borderWidth: 1, borderColor: theme.danger } : null]}>
        <Seal testID="sent-ring" size={newest ? 20 : 16} label="" state={form.ring} progress={form.ring === "loading" && form.key === "sent.done.download" ? 0.3 : 0} haptics={false} />
        <Text style={[type.bodySmall, styles.text, { color: theme.text2 }]}>
          {at < 0 ? (
            said
          ) : (
            <>
              {said.slice(0, at)}
              <Text testID="sent-value" style={[type.strong, styles.value, { color: broken ? theme.danger : theme.sealed }]}>
                {value}
              </Text>
              {said.slice(at + value.length)}
            </>
          )}
          {broken && !live ? <Text style={[type.strong, { color: theme.danger }]}>{`\n${warning}`}</Text> : null}
        </Text>
        {newest ? <Icon name="chevronRight" size={14} color={theme.text3} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: { minHeight: MIN_TOUCH, justifyContent: "center", alignSelf: "flex-start", marginTop: -6, maxWidth: "100%" },
  targetEnd: { alignSelf: "flex-end" },
  line: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 32, paddingVertical: 6 },
  lineEnd: { flexDirection: "row-reverse" },
  boxed: { borderRadius: 10, paddingLeft: 8, paddingRight: 10 },
  text: { flexShrink: 1 },
  value: { fontVariant: ["tabular-nums"] },
});
