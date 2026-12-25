import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Icon, type Theme } from "@inborn/ui";
import { PAYWALL_BULLETS, type PaywallPlace } from "@inborn/core";
import { useType } from "../../services/type";

/** What Premium does, each line with what Free already does under it, then what stays free for everyone. */
export function ValueLines({ place, theme }: { place: PaywallPlace; theme: Theme }) {
  const type = useType();
  const { t } = useTranslation();
  return (
    <View testID="paywall-values" style={styles.list}>
      {PAYWALL_BULLETS[place].map((feature) => (
        <View key={feature} style={styles.row}>
          <Icon name="check" size={18} color={theme.accent} style={styles.icon} />
          <View style={styles.text}>
            <Text style={[type.body, type.strong, { color: theme.text }]}>{t(`paywall.pro.${feature}`)}</Text>
            <Text style={[type.bodySmall, { color: theme.text2 }]}>{t(`paywall.pro.${feature}.sub`)}</Text>
          </View>
        </View>
      ))}
      <Text testID="paywall-always-free" style={[type.bodySmall, { color: theme.text2 }]}>
        {place === "phone" ? t("paywall.alwaysFree") : t("paywall.alwaysFree.computer")}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  icon: { marginTop: 3 },
  text: { flex: 1, gap: 2 },
});
