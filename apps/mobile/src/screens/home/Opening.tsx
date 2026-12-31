import { type ReactNode, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, BackHandler, Easing, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useIsFocused } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { easing, MIN_TOUCH, motion } from "@inborn/ui";
import { IconButton } from "../../components/IconButton";
import { LanguageButton } from "../../components/LanguageButton";
import { BannerSpacer } from "../../components/shell/bannerInset";
import { Actions, Button } from "../../components/shell/primitives";
import { useTheme } from "../../lib/theme";
import { useContentMaxWidth } from "../../lib/useLayout";
import { useLongPage } from "../../lib/useLongPage";
import { useWriter } from "../../recordings/useWriter";
import { useType } from "../../services/type";
import { userTap } from "../../vault/intent";
import { getVault } from "../../vault/store";
import type { First } from "./first";
import { Begin, Check, Gets } from "./OpeningSteps";
import { TopBar } from "./TopBar";

type Step = 1 | 2 | 3;
const PAGE: Record<Step, string> = { 1: "opening", 2: "opening-proof", 3: "opening-first" };

interface Props {
  onSkip: () => void;
  /** What to do first, or null on a phone that was not asked. */
  onDone: (first: First | null) => void;
}

/** What a new install sees, once: what one gets, how to check it, and what to begin with. */
export function Opening({ onSkip, onDone }: Props) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const inFront = useIsFocused();
  const maxWidth = useContentMaxWidth();
  const writer = useWriter();
  const { long, scroll } = useLongPage();
  const still = useRef(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => (still.current = on));
  }, []);
  const [step, setStep] = useState<Step>(1);
  const [moved, setMoved] = useState(false);
  const [first, setFirst] = useState<First>("ask");
  const asks = writer.kind !== "none";
  /* The phone may find out meanwhile that it has no model to fetch: then there is nothing to ask. */
  const at: Step = step === 3 && !asks ? 2 : step;
  const go = (to: Step) => {
    setMoved(true);
    setStep(to);
  };
  useEffect(() => {
    if (at === 1 || !inFront) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      go(at === 3 ? 2 : 1);
      return true;
    });
    return () => sub.remove();
  }, [at, inFront]);
  const offered = at === 3 && writer.kind === "offer" ? writer : null;
  const next = () => {
    if (at === 1) return go(2);
    if (at === 2) return asks ? go(3) : onDone(null);
    if (offered) void getVault().install(offered.id, userTap(offered.bytes));
    onDone(first);
  };
  const skip = (
    <Pressable testID="opening-skip" accessibilityRole="button" onPress={onSkip} style={({ pressed }) => [styles.skip, pressed ? styles.pressed : null]}>
      <Text style={[type.bodySmall, type.strong, { color: theme.text2 }]}>{t("opening.skip")}</Text>
    </Pressable>
  );
  return (
    <View testID={PAGE[at]} style={[styles.flex, { backgroundColor: theme.bg, paddingTop: insets.top }]}>
      {at === 1 ? (
        <TopBar>
          <LanguageButton />
          {skip}
        </TopBar>
      ) : (
        <View style={[styles.bar, { maxWidth }]}>
          <IconButton testID="opening-back" icon="chevronLeft" label={t("a11y.back")} onPress={() => go(at === 3 ? 2 : 1)} />
          {skip}
        </View>
      )}
      <BannerSpacer />
      <FadeIn key={at} on={moved && !still.current}>
        <ScrollView {...scroll}>{at === 1 ? <Gets moved={moved} /> : at === 2 ? <Check modelHere={writer.kind === "ready"} /> : <Begin first={first} onPick={setFirst} writer={writer} />}</ScrollView>
      </FadeIn>
      <View style={[styles.foot, { borderTopColor: long ? theme.border : "transparent", paddingBottom: insets.bottom + 12 }]}>
        <Actions style={styles.actions}>
          <Button testID="opening-continue" title={t(offered ? "opening.download" : "opening.continue")} onPress={next} />
          {offered ? <Button testID="opening-later" variant="link" title={t("opening.notNow")} onPress={() => onDone(first)} /> : null}
        </Actions>
      </View>
    </View>
  );
}

/** A new step fades in; with reduced motion it is simply there. */
function FadeIn({ on, children }: { on: boolean; children: ReactNode }) {
  const shown = useRef(new Animated.Value(on ? 0 : 1)).current;
  useEffect(() => {
    if (on) Animated.timing(shown, { toValue: 1, duration: motion.state, easing: Easing.bezier(...easing.out), useNativeDriver: true }).start();
  }, []);
  return <Animated.View style={[styles.flex, { opacity: shown }]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: { width: "100%", alignSelf: "center", flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: MIN_TOUCH, paddingHorizontal: 6 },
  skip: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
  pressed: { opacity: 0.6 },
  foot: { paddingTop: 12, paddingHorizontal: 16, borderTopWidth: StyleSheet.hairlineWidth },
  actions: { gap: 4 },
});
