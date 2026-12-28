import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { BannerSpacer } from "../../components/shell/bannerInset";
import { useTheme } from "../../services/theme";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, MIN_TOUCH, radius } from "@inborn/ui";
import { FREE_DOCUMENTS, type PaywallPlace, type PaywallReason, type ProductId, type Store } from "@inborn/core";
import { DEV_AUTOBUY, DEV_RESULT_FILE, devBuild } from "../../licence/devFlags";
import { useLicenceState } from "../../licence/hooks";
import { writeLicenceResult } from "../../licence/storage";
import { useWriter } from "../../recordings/useWriter";
import { LicenceKeySheet } from "./LicenceKeySheet";
import { paywallStatus } from "./status";
import { TierCard } from "./TierCard";
import { ValueLines } from "./ValueLines";
import { WebStoreBlock } from "./WebStoreBlock";
import { useType } from "../../services/type";

export interface PaywallScreenProps {
  onClose: () => void;
  /** Which locked tap opened this, so the first line answers that tap instead of pitching (§12.3). */
  reason?: PaywallReason | null;
  /** Opens the in-app legal documents (docs/legal); the host decides how they are shown. */
  onOpenDoc?: (doc: "terms" | "privacy") => void;
  /** Presented as a sheet over another screen: iOS already keeps it clear of the status bar. */
  modal?: boolean;
}

const storeName = (t: (k: string) => string, store: Store | null): string => (store === "app-store" ? t("paywall.store.appStore") : store === "play" ? t("paywall.store.play") : store === "microsoft-store" ? t("paywall.store.microsoft") : t("paywall.store.licenceKey"));

/** S60: why it opened, what Premium does beside what Free does, one price, Restore, the one-store rule. */
export function PaywallScreen({ onClose, reason, onOpenDoc, modal }: PaywallScreenProps) {
  const type = useType();
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { manager, state } = useLicenceState();
  const [keySheet, setKeySheet] = useState(false);
  const writes = useWriter().kind !== "none";
  const autobuyDone = useRef(false);

  useEffect(() => () => manager?.acknowledgePurchaseUi(), [manager]);

  /* Headless simulator proof: buy the named product once the store answered, then record the outcome (dev bundles only). */
  useEffect(() => {
    if (!devBuild() || !DEV_AUTOBUY || !manager || !state || state.phase !== "ready" || autobuyDone.current) return;
    autobuyDone.current = true;
    const product: string = DEV_AUTOBUY;
    writeLicenceResult(DEV_RESULT_FILE, { step: "before", tier: state.entitlement.tier, storeReachable: state.storeReachable, fromCache: state.entitlement.fromCache, prices: state.prices });
    if (product === "restore") void manager.restore();
    else if (product === "none") return;
    else if (state.entitlement.tier === "free" || manager.offers().some((o) => o.productId === product)) setTimeout(() => void manager.buy(product as ProductId), 1500);
  }, [manager, state]);
  useEffect(() => {
    if (!devBuild() || !DEV_AUTOBUY || !state || state.phase !== "ready") return;
    if (state.purchase.kind === "done" || state.purchase.kind === "failed" || state.restore.kind === "done" || state.restore.kind === "failed") {
      writeLicenceResult(DEV_RESULT_FILE, { step: "after", tier: state.entitlement.tier, purchase: state.purchase, restore: state.restore, storeReachable: state.storeReachable, fromCache: state.entitlement.fromCache, graceEndsAt: state.entitlement.graceEndsAt, rejected: state.rejected, transactionId: state.entitlement.purchase?.transactionId, environment: state.entitlement.purchase?.environment });
    }
  }, [state]);

  if (!manager || !state) {
    return <View style={[styles.root, { backgroundColor: theme.bg }]} />;
  }

  const store = manager.store;
  const tier = state.entitlement.tier;
  const offers = manager.offers();
  const place: PaywallPlace = store === "licence-key" || store === "microsoft-store" ? "computer" : "phone";
  const busyProduct = state.purchase.kind === "purchasing" ? state.purchase.productId : null;
  const owned = tier !== "free";
  const purchase = state.entitlement.purchase;
  const when = (ms: number) => new Intl.DateTimeFormat(i18n.language, { month: "short", day: "numeric" }).format(new Date(ms));

  const status = (): { text: string; tone: "info" | "danger" | "ok" } | null => {
    const found = state.restore.kind === "done" ? state.restore.found : 0;
    switch (paywallStatus(state)) {
      case "bought":
        return { text: t("paywall.owned.pro"), tone: "ok" };
      case "buyFailed":
        return { text: t("paywall.failed", { code: state.purchase.kind === "failed" ? state.purchase.code : "" }), tone: "danger" };
      case "restoring":
        return { text: t("paywall.restoring"), tone: "info" };
      case "restored":
        return { text: t("paywall.restored", { count: found }), tone: found ? "ok" : "info" };
      case "restoreFailed":
        return { text: t("paywall.restoreFailed"), tone: "danger" };
      case "codeFailed":
        return { text: t("paywall.code.failed"), tone: "danger" };
      case "pending":
        return { text: t("paywall.pending"), tone: "info" };
    }
    if (state.storeReachable === false && store) {
      if (state.entitlement.fromCache && state.entitlement.graceEndsAt && tier === "free") return { text: t("paywall.graceExpired"), tone: "danger" };
      return { text: t("paywall.offline"), tone: "info" };
    }
    return null;
  };
  const line = status();
  /* Each tap starts clean: what an earlier one came to must not stand as the answer to this one. */
  const fresh = (act: () => Promise<void>) => () => {
    manager.acknowledgePurchaseUi();
    void act();
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.bg, paddingTop: modal && Platform.OS === "ios" ? 12 : insets.top + 8 }]}>
      <View style={styles.header}>
        <Pressable testID="close-paywall" accessibilityRole="button" accessibilityLabel={t("paywall.close")} onPress={onClose} hitSlop={8} style={styles.headerBtn}>
          <Icon name="x" size={20} color={theme.text2} />
        </Pressable>
        <View style={styles.headerBtn} />
      </View>
      <BannerSpacer />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}>
        <Text testID="paywall-title" style={[type.display, { color: theme.text }]}>
          {t("paywall.title")}
        </Text>
        <Text style={[type.body, { color: theme.text2 }]}>{t("paywall.sub")}</Text>
        {reason ? (
          <Text testID="paywall-why" style={[type.body, styles.why, { color: theme.accent, borderColor: theme.accent }]}>
            {t(`paywall.why.${reason}`, { limit: FREE_DOCUMENTS })}
          </Text>
        ) : null}

        {store === null ? null : <ValueLines place={place} theme={theme} reason={reason} writes={writes} />}

        {owned ? (
          <View testID="owned" style={[styles.owned, { borderColor: theme.sealed, backgroundColor: theme.surface1 }]}>
            <Text style={[type.monoLabel, { color: theme.sealed }]}>{t("paywall.owned.pro")}</Text>
            <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("paywall.owned.sub", { store: storeName(t, store) })}</Text>
            {purchase?.familyShared ? <Text style={[type.mono, styles.mono, { color: theme.text3 }]}>{t("paywall.familyShared")}</Text> : null}
            {state.entitlement.fromCache && state.entitlement.graceEndsAt ? <Text style={[type.mono, styles.mono, { color: theme.text3 }]}>{t("paywall.grace", { when: when(state.entitlement.graceEndsAt) })}</Text> : null}
          </View>
        ) : null}

        {line ? (
          <Text testID="paywall-status" style={[type.bodySmall, { color: line.tone === "danger" ? theme.danger : line.tone === "ok" ? theme.sealed : theme.text2 }]}>
            {line.text}
          </Text>
        ) : null}

        {store === null ? (
          <WebStoreBlock theme={theme} />
        ) : (
          <View style={styles.cards}>
            {offers.map((offer, i) => (
              <TierCard key={offer.productId} offer={offer} price={manager.priceOf(offer.productId)} theme={theme} primary={i === 0} busy={busyProduct === offer.productId} disabled={busyProduct !== null || state.purchase.kind === "pending" || state.restore.kind === "running" || store === "licence-key"} onBuy={fresh(() => manager.buy(offer.productId))} />
            ))}
          </View>
        )}

        {store ? (
          <View style={styles.links}>
            {store === "licence-key" ? (
              <Pressable testID="enter-key" accessibilityRole="button" onPress={() => setKeySheet(true)} style={styles.legalLink}>
                <Text style={[type.bodySmall, type.strong, styles.link, { color: theme.text }]}>{t("paywall.key.title")}</Text>
              </Pressable>
            ) : (
              <Pressable testID="restore" accessibilityRole="button" disabled={busyProduct !== null || state.restore.kind === "running"} onPress={fresh(() => manager.restore())} style={styles.legalLink}>
                <Text style={[type.bodySmall, type.strong, styles.link, { color: theme.text }]}>{t("paywall.restore")}</Text>
              </Pressable>
            )}
            {manager.canRedeemStoreCode() ? (
              <Pressable testID="redeem-code" accessibilityRole="button" disabled={busyProduct !== null || state.code.kind === "opening"} onPress={fresh(() => manager.redeemStoreCode())} style={styles.legalLink}>
                <Text style={[type.bodySmall, type.strong, styles.link, { color: theme.text }]}>{t("paywall.code.title")}</Text>
              </Pressable>
            ) : null}
            {Platform.OS === "ios" ? <Text style={[type.mono, styles.mono, { color: theme.text3 }]}>{state.familyShareable ? t("paywall.familySharing.ios") : t("paywall.familySharing.iosOff")}</Text> : null}
            {Platform.OS === "android" ? <Text style={[type.mono, styles.mono, { color: theme.text3 }]}>{t("paywall.familySharing.play")}</Text> : null}
          </View>
        ) : null}

        {store ? <Text style={[type.bodySmall, styles.footer, { color: theme.text3 }]}>{t("paywall.oneStore", { store: storeName(t, store) })}</Text> : null}
        <View style={styles.legal}>
          <Pressable accessibilityRole="link" onPress={() => onOpenDoc?.("terms")} style={styles.legalLink}>
            <Text style={[type.mono, styles.mono, { color: theme.text2 }]}>{t("paywall.terms")}</Text>
          </Pressable>
          <Text style={[type.mono, styles.mono, { color: theme.text3 }]}>·</Text>
          <Pressable accessibilityRole="link" onPress={() => onOpenDoc?.("privacy")} style={styles.legalLink}>
            <Text style={[type.mono, styles.mono, { color: theme.text2 }]}>{t("paywall.privacy")}</Text>
          </Pressable>
        </View>
        {devBuild() && state.rejected.length ? <Text style={[type.mono, styles.mono, styles.centered, { color: theme.text3 }]}>{`refused: ${state.rejected.join(", ")}`}</Text> : null}
      </ScrollView>
      {keySheet ? <LicenceKeySheet manager={manager} theme={theme} onClose={() => setKeySheet(false)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12 },
  headerBtn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: "center", justifyContent: "center" },
  list: { paddingHorizontal: 20, gap: 14, maxWidth: 560, width: "100%", alignSelf: "center" },
  cards: { gap: 12 },
  owned: { borderWidth: 1, borderRadius: radius.card, padding: 14, gap: 4 },
  why: { borderLeftWidth: 2, paddingLeft: 10 },
  links: { alignItems: "center" },
  link: { textDecorationLine: "underline" },
  mono: { textAlign: "center" },
  footer: { textAlign: "center" },
  legal: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 10 },
  legalLink: { minHeight: MIN_TOUCH, justifyContent: "center", paddingHorizontal: 4 },
  centered: { textAlign: "center" },
});
