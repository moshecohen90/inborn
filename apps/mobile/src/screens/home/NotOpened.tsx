import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/shell/primitives";
import { useTheme } from "../../lib/theme";
import { useAppServices } from "../../services/AppServices";
import { useType } from "../../services/type";

/** In place of Home when what is kept here would not open: an empty list would read as "everything is gone". */
export function NotOpened() {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { openAgain } = useAppServices();
  return (
    <View testID="not-opened" style={[styles.root, { backgroundColor: theme.bg, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
      <Text accessibilityRole="alert" style={[type.body, styles.text, { color: theme.text }]}>
        {t("home.notOpened")}
      </Text>
      <Button testID="open-again" title={t("vault.retry")} onPress={() => void openAgain()} />
      <Button testID="open-settings" title={t("settings.title")} variant="link" onPress={() => router.push("/settings")} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "center", paddingHorizontal: 24, gap: 16 },
  text: { textAlign: "center" },
});
