import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { formatBytes } from "@inborn/core";
import { compactChrome, Icon } from "@inborn/ui";
import { useFontScale, useTheme } from "../lib/theme";
import { doorFace } from "../proof/doorFace";
import { meterKind } from "../proof/meterSource";
import type { Reading } from "../proof/reading";
import { useType } from "../services/type";
import { Seal } from "./Seal";

/** What the app has sent since it was installed, always in sight, and the way to check it. `small`: in a sidebar. */
export function ProofDoor({ reading, small = false, onOpen, testID }: { reading: Reading; small?: boolean; onOpen?: () => void; testID: string }) {
  const theme = useTheme();
  const type = useType();
  const router = useRouter();
  const { t } = useTranslation();
  const compact = compactChrome(useFontScale());
  const face = doorFace(meterKind() === "counter", reading);
  const value = face.sent === null ? null : formatBytes(face.sent);
  const said = t(face.key, { sent: value ?? "" });
  const at = value === null ? -1 : said.indexOf(value);
  const tone = face.ring === "unsealed" ? theme.danger : theme.sealed;
  const words = small ? type.bodySmall : type.body;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${said}. ${t("proof.title")}`}
      onPress={onOpen ?? (() => router.push("/proof"))}
      style={({ pressed }) => [styles.door, small ? styles.small : null, pressed ? styles.pressed : null]}
    >
      <Seal size={small ? 24 : 28} label="" state={face.ring} progress={face.fetching ? 0.3 : 0} haptics={false} />
      <Text style={[words, styles.words, { color: at < 0 && face.ring === "unsealed" ? theme.danger : theme.text }]}>
        {value === null || at < 0 ? (
          said
        ) : (
          <>
            {said.slice(0, at)}
            <Text style={[type.strong, styles.value, { color: tone }]}>{value}</Text>
            {said.slice(at + value.length)}
          </>
        )}
      </Text>
      {small || compact ? null : <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("proof.title")}</Text>}
      <View>
        <Icon name="chevronRight" size={18} color={theme.text3} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  door: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 8, paddingLeft: 16, paddingRight: 10 },
  small: { gap: 10, minHeight: 48 },
  pressed: { opacity: 0.7 },
  words: { flex: 1 },
  value: { fontVariant: ["tabular-nums"] },
});
