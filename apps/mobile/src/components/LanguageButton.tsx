import { Pressable, StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Icon, MIN_TOUCH } from "@inborn/ui";
import { languageName } from "../lib/languageName";
import { useTheme } from "../lib/theme";
import { useType } from "../services/type";

/** The language the app speaks now, in its own name, and the way to another one. `compact`: the globe alone. */
export function LanguageButton({ compact = false }: { compact?: boolean }) {
  const theme = useTheme();
  const type = useType();
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const language = languageName(i18n.language);
  return (
    <Pressable testID="open-language" accessibilityRole="button" accessibilityLabel={t("opening.language", { language })} onPress={() => router.push("/settings/language")} style={({ pressed }) => [styles.button, compact ? styles.compact : null, pressed ? styles.pressed : null]}>
      <Icon name="globe" size={compact ? 21 : 18} color={theme.text2} />
      {compact ? null : <Text style={[type.bodySmall, type.strong, { color: theme.text2 }]}>{language}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: MIN_TOUCH, minWidth: MIN_TOUCH, paddingHorizontal: 10 },
  compact: { paddingHorizontal: 0 },
  pressed: { opacity: 0.6 },
});
