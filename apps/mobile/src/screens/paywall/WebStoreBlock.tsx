import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { radius, type Theme } from "@inborn/ui";
import { fallbackPrice, offersFor } from "@inborn/core";
import { StoreBadges } from "../../web/StoreBadges";
import { useType } from "../../services/type";
import { ValueLines } from "./ValueLines";

/**
 * What a browser reader gets instead of a Buy button: what the app adds, its US list price and the way to the app that
 * sells it.
 */
export function WebStoreBlock({ theme }: { theme: Theme }) {
  const { t } = useTranslation();
  const type = useType();
  const offers = offersFor("free", Date.now(), null);
  return (
    <View testID="web-store-block" style={styles.root}>
      <Text testID="web-paywall-title" style={[type.title, { color: theme.text }]}>
        {t("paywall.web.title")}
      </Text>
      <Text style={[type.body, { color: theme.text2 }]}>{t("paywall.web.sub")}</Text>
      <ValueLines place="phone" theme={theme} />
      <View style={styles.prices}>
        {offers.map((offer) => (
          <View key={offer.productId} testID={`web-price-${offer.tier}`} style={[styles.card, { borderColor: theme.border, backgroundColor: theme.surface1 }]}>
            <Text style={[type.monoLabel, styles.tier, { color: theme.text }]}>{t("paywall.pro.name")}</Text>
            <Text style={[type.title, { color: theme.text }]}>{t("paywall.priceLine", { price: fallbackPrice(offer.productId).display })}</Text>
          </View>
        ))}
      </View>
      <Text testID="web-price-note" style={[type.mono, { color: theme.text3 }]}>
        {t("paywall.web.priceNote")}
      </Text>
      {/* Windows and macOS have no listing yet, and the site's Get section says so; a Desktop badge here contradicted it. */}
      <StoreBadges testID="web-get" />
      <Text testID="web-stays-free" style={[type.bodySmall, { color: theme.text3 }]}>{t("paywall.noStore")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  prices: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  card: { flexGrow: 1, flexBasis: 220, borderWidth: 1, borderRadius: radius.card, padding: 16, gap: 6 },
  tier: { letterSpacing: 1.5 },
});
