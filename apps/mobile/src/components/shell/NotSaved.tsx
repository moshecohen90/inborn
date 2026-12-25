import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";

/** A change that could not be written, told where it was made: the same button tries again. */
export function NotSaved({ shown }: { shown: boolean }) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  if (!shown) return null;
  return (
    <Text testID="not-saved" accessibilityRole="alert" accessibilityLiveRegion="assertive" style={[type.bodySmall, { color: theme.danger }]}>
      {t("share.saveFailed")}
    </Text>
  );
}
