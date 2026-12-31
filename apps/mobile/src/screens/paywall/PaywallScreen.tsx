import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, AppState, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, MIN_TOUCH, radius, sealMark } from "@inborn/ui";
import { PRODUCTS, STORE_UNREACHABLE, type PaywallPlace, type PaywallReason, type ProductId, type Store } from "@inborn/core";
import { BannerSpacer } from "../../components/shell/bannerInset";
import { Actions, Button } from "../../components/shell/primitives";
import { useLargeText, useTheme } from "../../lib/theme";
import { useWide } from "../../lib/useLayout";
import { useLongPage } from "../../lib/useLongPage";
import { DEV_AUTOBUY, DEV_RESULT_FILE, devBuild } from "../../licence/devFlags";
import { useLicenceState } from "../../licence/hooks";
import { askStore } from "../../licence/licence";
import { writeLicenceResult } from "../../licence/storage";
import { useWriter } from "../../recordings/useWriter";
import { font, useType } from "../../services/type";
import { LicenceKeySheet } from "./LicenceKeySheet";
import { PlanTable } from "./PlanTable";
import { paywallStatus } from "./status";
import { WebStoreBlock } from "./WebStoreBlock";

/** A window lower than this has no room for the large headline. */
const SHORT_WINDOW = 700;
/** A store that has not answered by now is treated as out of reach until it does. */
const STORE_PATIENCE_MS = 5_000;
/** The step before this one ends in a button on the same spot: its second tap must not open a purchase. */
const SECOND_TAP_MS = 800;

export interface PaywallScreenProps {
  onClose: () => void;
  /** Which locked tap opened this, so the first line answers that tap instead of pitching (§12.3). */
  reason?: PaywallReason | null;
  /** Opens the in-app legal documents (docs/legal); the host decides how they are shown. */
  onOpenDoc?: (doc: "terms" | "privacy") => void;
  /** Presented as a sheet over another screen: iOS already keeps it clear of the status bar. */
  modal?: boolean;
  /** The second step of the opening: nobody was refused anything yet. */
  intro?: boolean;
}

const storeName = (t: (k: string) => string, store: Store | null): string => (store === "app-store" ? t("paywall.store.appStore") : store === "play" ? t("paywall.store.play") : store === "microsoft-store" ? t("paywall.store.microsoft") : t("paywall.store.licenceKey"));

/** S60: what Free gives beside what Premium gives, one price, and two ways on that stay in reach: buy it, or go on without. */
export function PaywallScreen({ onClose, reason, onOpenDoc, modal, intro }: PaywallScreenProps) {
  const type = useType();
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const short = useWindowDimensions().height < SHORT_WINDOW;
  const wide = useWide();
  const large = useLargeText();
  const { long, scroll } = useLongPage();
  const { manager, state } = useLicenceState();
  const [keySheet, setKeySheet] = useState(false);
  const [late, setLate] = useState(false);
  const writes = useWriter().kind !== "none";
  const autobuyDone = useRef(false);
  const shownAt = useRef(Date.now());
  const title = useRef<Text>(null);

  useEffect(() => () => manager?.acknowledgePurchaseUi(), [manager]);

  const waiting = !!manager?.store && !!state && (state.phase !== "ready" || state.storeReachable === null);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setLate(true), STORE_PATIENCE_MS);
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [waiting]);

  /* On iPhone this page is where the App Store is asked, every time it opens: an approved Ask to Buy or a refund is found here. A first launch without a connection must be able to buy later without a restart. */
  useEffect(() => {
    if (!manager?.store) return;
    const retry = () => {
      const offer = manager.offers()[0];
      if (manager.state.phase === "ready" && offer && !manager.priceOf(offer.productId).fromStore) void askStore();
    };
    if (Platform.OS === "ios") void askStore();
    else retry();
    const sub = AppState.addEventListener("change", (s) => (s === "active" ? retry() : undefined));
    return () => sub.remove();
  }, [manager]);

  const bought = state?.purchase.kind === "done";
  useEffect(() => {
    if (bought && title.current) AccessibilityInfo.sendAccessibilityEvent(title.current, "focus");
  }, [bought]);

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
      writeLicenceResult(DEV_RESULT_FILE, { step: "after", tier: state.entitlement.tier, purchase: state.purchase, restore: state.restore, storeReachable: state.storeReachable, fromCache: state.entitlement.fromCache, rejected: state.rejected, transactionId: state.entitlement.purchase?.transactionId, environment: state.entitlement.purchase?.environment });
    }
  }, [state]);

  const page = [styles.flex, { backgroundColor: theme.bg, paddingTop: modal && Platform.OS === "ios" ? 12 : insets.top }];
  const footStyle = [styles.foot, { borderTopColor: long ? theme.border : "transparent", paddingBottom: insets.bottom + 12 }];
  const cross = (
    <Pressable testID="close-paywall" accessibilityRole="button" accessibilityLabel={t("paywall.close")} onPress={onClose} style={styles.close}>
      <Icon name="x" size={20} color={theme.text2} />
    </Pressable>
  );
  const goOn = (
    <Pressable testID="paywall-free" accessibilityRole="button" onPress={onClose} style={styles.goOn}>
      <Text style={[type.bodySmall, type.strong, styles.underlined, styles.goOnText, { color: theme.text }]}>{intro ? t("paywall.free") : t("paywall.notNow")}</Text>
    </Pressable>
  );

  if (!manager || !state) {
    return (
      <View style={page}>
        <View style={styles.bar}>{cross}</View>
        <View style={styles.flex} />
        {intro ? <View style={footStyle}>{goOn}</View> : null}
      </View>
    );
  }

  const store = manager.store;
  const { tier, purchase } = state.entitlement;
  const owned = tier !== "free";
  const offer = manager.offers()[0];
  const price = offer ? manager.priceOf(offer.productId) : null;
  const place: PaywallPlace = store === "licence-key" || store === "microsoft-store" ? "computer" : "phone";
  const buying = state.purchase.kind === "purchasing";
  const restoring = state.restore.kind === "running";
  const loading = waiting && !late;
  const launchEnds = loading ? undefined : offer?.endsAt;
  const later = manager.priceOf(PRODUCTS.pro);
  const when = (ms: number) => new Intl.DateTimeFormat(i18n.language, { month: "short", day: "numeric" }).format(new Date(ms));

  const status = (): { text: string; tone: "info" | "danger" } | null => {
    if (owned) return store && state.storeReachable === false ? { text: Platform.OS === "android" ? t("paywall.offline.android") : t("paywall.offline"), tone: "info" } : null;
    switch (paywallStatus(state)) {
      case "buyFailed": {
        const code = state.purchase.kind === "failed" ? state.purchase.code : "";
        return { text: code === STORE_UNREACHABLE ? t("paywall.restoreFailed") : t("paywall.failed", { code }), tone: "danger" };
      }
      case "restoring":
        return { text: t("paywall.restoring"), tone: "info" };
      case "restored":
        return { text: t("paywall.restored", { count: state.restore.kind === "done" ? state.restore.found : 0 }), tone: "info" };
      case "restoreFailed":
        return { text: t("paywall.restoreFailed"), tone: "danger" };
      case "codeFailed":
        return { text: t("paywall.code.failed"), tone: "danger" };
      case "pending":
        return { text: t("paywall.pending"), tone: "info" };
    }
    return null;
  };
  const line = status();
  /* Each tap starts clean: what an earlier one came to must not stand as the answer to this one. */
  const fresh = (act: () => Promise<void>) => () => {
    manager.acknowledgePurchaseUi();
    void act();
  };

  const link = (label: string, onPress: () => void, { testID, disabled, role = "link" }: { testID?: string; disabled?: boolean; role?: "link" | "button" } = {}) => (
    <Pressable testID={testID} accessibilityRole={role} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} style={styles.link}>
      <Text style={[type.bodySmall, styles.underlined, { color: theme.text2 }]}>{label}</Text>
    </Pressable>
  );
  const recover =
    !store || owned ? null : store === "licence-key" ? (
      <Pressable testID="enter-key" accessibilityRole="button" onPress={() => setKeySheet(true)} style={styles.recover}>
        <Text style={[type.bodySmall, type.strong, { color: theme.text2 }]}>{t("paywall.key.title")}</Text>
      </Pressable>
    ) : (
      <Pressable testID="restore" accessibilityRole="button" accessibilityLabel={t("paywall.restore")} accessibilityState={{ disabled: buying || restoring }} disabled={buying || restoring} onPress={fresh(() => manager.restore())} style={styles.recover}>
        <Text style={[type.bodySmall, type.strong, { color: theme.text2 }]}>{large ? t("paywall.restore") : t("paywall.restore.short")}</Text>
      </Pressable>
    );
  const small = [type.caption, styles.small, { color: theme.text3 }];

  const foot =
    store === null ? null : (
      <Actions style={wide ? styles.wideFoot : null}>
        {line ? (
          <Text testID="paywall-status" accessibilityLiveRegion="polite" style={[type.bodySmall, { color: line.tone === "danger" ? theme.danger : theme.text2 }]}>
            {line.text}
          </Text>
        ) : null}
        {owned ? (
          <Button testID="paywall-continue" title={t("opening.continue")} onPress={onClose} />
        ) : (
          <>
            {offer && price ? (
              <View>
                <View style={styles.price}>
                  {loading ? <View testID="price-loading" style={[styles.blank, { backgroundColor: theme.border }]} /> : <Text testID={`price-${offer.productId}`} style={[type.title, { color: theme.text }]}>{price.display}</Text>}
                  {launchEnds && !large ? <Text style={[type.monoLabel, styles.chip, { color: theme.ctaText, backgroundColor: sealMark.clasp }]}>{t("paywall.launch")}</Text> : null}
                  <Text testID="paywall-once" style={[type.bodySmall, launchEnds ? styles.onceLaunch : styles.once, { color: theme.text2 }]}>{launchEnds && later.fromStore === price.fromStore ? t("paywall.once.launch", { price: later.display, date: when(launchEnds) }) : t("paywall.once")}</Text>
                </View>
                {loading || price.fromStore ? null : <Text testID="paywall-price-offline" style={[type.bodySmall, { color: theme.text2 }]}>{t("paywall.price.offline")}</Text>}
              </View>
            ) : null}
            {offer ? <Button testID={`buy-${offer.productId}`} title={t("paywall.buy")} trailing={buying ? <ActivityIndicator color={theme.text3} /> : undefined} disabled={waiting || restoring || state.purchase.kind === "pending" || store === "licence-key"} onPress={() => (Date.now() - shownAt.current < SECOND_TAP_MS ? undefined : fresh(() => manager.buy(offer.productId))())} /> : null}
            {goOn}
          </>
        )}
      </Actions>
    );

  return (
    <View testID="paywall" style={page}>
      <View style={styles.bar}>
        {cross}
        {large ? null : recover}
      </View>
      <BannerSpacer />
      <ScrollView style={styles.flex} {...scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.page, short ? styles.shortPage : null, wide || !store ? { paddingBottom: insets.bottom + 24 } : null]}>
        <View testID={owned ? "owned" : undefined} style={styles.head}>
          {owned ? <Icon name="check" size={26} color={theme.sealed} /> : null}
          <Text ref={title} testID="paywall-title" accessibilityRole="header" style={[short ? type.title : type.display, { color: theme.text }]}>
            {owned ? t("paywall.owned.pro") : t("paywall.title")}
          </Text>
          <Text style={[type.body, { color: theme.text2 }]}>{owned ? t("paywall.owned.sub", { store: storeName(t, store) }) : t("paywall.sub")}</Text>
          {owned && purchase?.familyShared ? <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("paywall.familyShared")}</Text> : null}
        </View>
        {reason && !intro && !owned ? (
          <Text testID="paywall-why" style={[type.body, styles.why, { color: theme.accent, borderColor: theme.accent }]}>
            {t(`paywall.why.${reason}`)}
          </Text>
        ) : null}

        {store === null ? (
          <WebStoreBlock theme={theme} />
        ) : (
          <PlanTable place={place} reason={reason} writes={writes} owned={owned} />
        )}
        {intro && writes && !owned ? <Text testID="paywall-documents" style={[type.bodySmall, { color: theme.text2 }]}>{t("paywall.documents")}</Text> : null}

        <View style={styles.links}>
          {large ? recover : null}
          {store && !owned && manager.canRedeemStoreCode() ? link(t("paywall.code.title"), fresh(() => manager.redeemStoreCode()), { testID: "redeem-code", disabled: buying || restoring || state.code.kind === "opening", role: "button" }) : null}
          {link(t("paywall.terms"), () => onOpenDoc?.("terms"), { testID: "paywall-terms" })}
          {link(t("paywall.privacy"), () => onOpenDoc?.("privacy"), { testID: "paywall-privacy" })}
        </View>
        {store && !owned ? (
          <View style={styles.lines}>
            <Text style={small}>{t("paywall.oneStore", { store: storeName(t, store) })}</Text>
            {!intro && Platform.OS === "ios" ? <Text style={small}>{state.familyShareable ? t("paywall.familySharing.ios") : t("paywall.familySharing.iosOff")}</Text> : null}
            {!intro && Platform.OS === "android" ? <Text style={small}>{t("paywall.familySharing.play")}</Text> : null}
          </View>
        ) : null}
        {devBuild() && state.rejected.length ? <Text style={small}>{`refused: ${state.rejected.join(", ")}`}</Text> : null}
        {wide ? foot : null}
      </ScrollView>
      {wide || !foot ? null : <View style={footStyle}>{foot}</View>}
      {keySheet ? <LicenceKeySheet manager={manager} theme={theme} onClose={() => setKeySheet(false)} /> : null}
    </View>
  );
}

const PAGE = 560;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: MIN_TOUCH, paddingHorizontal: 4, width: "100%", maxWidth: PAGE, alignSelf: "center" },
  close: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: "center", justifyContent: "center" },
  recover: { minHeight: MIN_TOUCH, justifyContent: "center", paddingHorizontal: 12 },
  page: { paddingTop: 8, paddingHorizontal: 16, paddingBottom: 12, gap: 14, maxWidth: PAGE, width: "100%", alignSelf: "center" },
  shortPage: { paddingTop: 0, gap: 12 },
  head: { gap: 6 },
  why: { borderLeftWidth: 2, paddingLeft: 10 },
  links: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", columnGap: 20 },
  link: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: "center", justifyContent: "center" },
  underlined: { textDecorationLine: "underline" },
  lines: { gap: 4 },
  small: { ...font("sans"), textAlign: "center" },
  goOn: { minHeight: MIN_TOUCH, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  goOnText: { textAlign: "center" },
  foot: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  wideFoot: { maxWidth: PAGE - 32 },
  price: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 8 },
  blank: { width: 72, height: 20, marginVertical: 4, borderRadius: 6 },
  once: { flexGrow: 1 },
  onceLaunch: { width: "100%" },
  chip: { borderRadius: radius.chip, overflow: "hidden", paddingHorizontal: 8, paddingVertical: 2 },
});
