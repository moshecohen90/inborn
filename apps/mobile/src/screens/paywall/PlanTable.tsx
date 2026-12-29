import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Icon, radius } from "@inborn/ui";
import { FREE_DOCUMENTS, paywallBullets, type PaywallPlace, type PaywallReason } from "@inborn/core";
import { MonoLabel } from "../../components/shell/primitives";
import { useLargeText, useTheme } from "../../lib/theme";
import { font, useType } from "../../services/type";

interface Props {
  place: PaywallPlace;
  /** What was tapped, first. */
  reason?: PaywallReason | null;
  /** Whether this phone can make documents at all. */
  writes?: boolean;
  /** Nothing left to compare: only what is theirs. */
  owned?: boolean;
}

/** What Free gives and what Premium gives, side by side, then what stays free for everyone. */
export function PlanTable({ place, reason, writes, owned }: Props) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const stacked = useLargeText();
  const line = { borderTopColor: theme.border };
  const said = (text: string) => <Text style={[type.bodySmall, { color: theme.text2 }]}>{text}</Text>;
  const sold = (text: string) => <Text style={[type.bodySmall, type.strong, { color: theme.text }]}>{text}</Text>;
  const free = <MonoLabel>{t("paywall.tier.free")}</MonoLabel>;
  const tint = owned ? null : { backgroundColor: theme.ctaTint };
  const premium = <MonoLabel color={theme.text}>{t("paywall.tier.pro")}</MonoLabel>;
  return (
    <View testID="paywall-values" style={[styles.table, { borderColor: theme.border, backgroundColor: theme.surface1 }]}>
      {stacked || owned ? null : (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.row}>
          <View style={styles.label} />
          <View style={[styles.cell, styles.free]}>{free}</View>
          <View style={[styles.cell, styles.premium, tint]}>{premium}</View>
        </View>
      )}
      {paywallBullets(place, reason, writes).map((feature, i) => {
        const row = t(`paywall.row.${feature}`);
        const has = t(`paywall.row.${feature}.free`, { limit: FREE_DOCUMENTS });
        const gets = t(`paywall.row.${feature}.pro`);
        const first = i === 0 && (stacked || owned);
        return (
          <View key={feature} testID={`paywall-row-${feature}`} accessible accessibilityLabel={owned ? `${row}: ${gets}` : t("paywall.row.a11y", { row, free: has, pro: gets })} style={[stacked ? styles.stack : styles.row, first ? null : [styles.line, line]]}>
            {stacked ? (
              <>
                <Text style={[type.heading, { color: theme.text }]}>{row}</Text>
                {owned ? null : (
                  <View>
                    {free}
                    {said(has)}
                  </View>
                )}
                <View style={owned ? null : [styles.stackPremium, tint]}>
                  {owned ? null : premium}
                  {sold(gets)}
                </View>
              </>
            ) : (
              <>
                <Text style={[type.bodySmall, font("sans", "500"), styles.cell, owned ? styles.ownedLabel : styles.label, { color: theme.text }]}>{row}</Text>
                {owned ? null : <View style={[styles.cell, styles.free]}>{said(has)}</View>}
                <View style={[styles.cell, styles.premium, tint]}>{sold(gets)}</View>
              </>
            )}
          </View>
        );
      })}
      {owned ? null : (
        <View testID="paywall-always-free" style={[styles.always, styles.line, line, { backgroundColor: theme.well }]}>
          <Icon name="check" size={18} color={theme.sealed} />
          <Text style={[type.bodySmall, styles.flex, { color: theme.text2 }]}>{place === "phone" ? t("paywall.alwaysFree") : t("paywall.alwaysFree.computer")}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  table: { borderWidth: 1, borderRadius: radius.card, overflow: "hidden" },
  row: { flexDirection: "row", paddingLeft: 14 },
  cell: { paddingVertical: 9 },
  line: { borderTopWidth: StyleSheet.hairlineWidth },
  label: { width: 94, paddingRight: 8 },
  ownedLabel: { width: 110, paddingRight: 8 },
  free: { flex: 1, paddingRight: 8 },
  premium: { flex: 1.25, paddingHorizontal: 10 },
  stack: { paddingVertical: 12, paddingHorizontal: 14, gap: 8 },
  stackPremium: { marginHorizontal: -6, paddingHorizontal: 6, paddingVertical: 6, borderRadius: radius.control },
  always: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 11, paddingHorizontal: 14 },
});
