import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { sealMark } from "@inborn/ui";
import { shape } from "../chat/styles";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";

/** Marks a row that comes with Premium; the row's own tap says what that is and what it costs. */
export function PremiumTag() {
  const type = useType();
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <View style={[shape.chip, { minHeight: 22, borderColor: sealMark.clasp, backgroundColor: sealMark.clasp }]}>
      <Text style={[type.monoLabel, { color: theme.ctaText }]}>{t("gate.locked.pro")}</Text>
    </View>
  );
}
