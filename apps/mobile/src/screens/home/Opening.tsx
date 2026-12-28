import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, Animated, BackHandler, Easing, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import type { Form } from "@inborn/core";
import { easing, MIN_TOUCH, motion } from "@inborn/ui";
import { BannerSpacer } from "../../components/shell/bannerInset";
import { Chip } from "../../components/shell/Chip";
import { Actions, Button, MonoLabel, shellStyles } from "../../components/shell/primitives";
import { useLargeText, useTheme } from "../../lib/theme";
import { useContentMaxWidth } from "../../lib/useLayout";
import type { ItemPlayer } from "../../recordings/player";
import type { Example, RecordingsService, Sample } from "../../recordings/service";
import { usePlayer } from "../../recordings/usePlayer";
import { useWriter } from "../../recordings/useWriter";
import { useType } from "../../services/type";
import { CheckTag } from "../item/CheckTag";
import { PlayButton } from "../item/PlayerBar";
import { openingOf } from "./samples";
import { TopBar } from "./TopBar";

type Group = Form["group"];
const CHOICES = ["law", "medicine", "other"] as const;
type Choice = (typeof CHOICES)[number];

const SHORT_WINDOW = 700;
const ARRIVAL_MS = 700;
const CHOICE_MS = 250;
const STRIKE_MS = 300;

interface Props {
  service: RecordingsService;
  samples: Record<Group, Sample>;
  leads: Group | null;
  onLeads: (leads: Group | null) => void;
  onDictate: () => void;
  onExample: (id: string) => void;
  onSkip: () => void;
}

/** The first screen of a new install, once: what comes out of a dictation, before any of one's own. */
export function Opening({ service, samples, leads, onLeads, onDictate, onExample, onSkip }: Props) {
  const theme = useTheme();
  const type = useType();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const maxWidth = useContentMaxWidth();
  const large = useLargeText();
  const short = useWindowDimensions().height < SHORT_WINDOW;
  const [choice, setChoice] = useState<Choice>(leads ?? "law");
  const [arriving, setArriving] = useState(true);
  const [still, setStill] = useState(false);
  const [height, setHeight] = useState({ page: 0, screen: 0 });
  const { row, example } = samples[choice === "medicine" ? "medicine" : "law"];
  const player = usePlayer(row.audio ? service.path(row.audio) : null, row.durationMs);
  const headline = useRef<Text>(null);
  useEffect(() => {
    if (headline.current) AccessibilityInfo.sendAccessibilityEvent(headline.current, "focus");
  }, []);
  const leave = (to: () => void) => () => {
    player.close();
    to();
  };
  const skip = leave(onSkip);
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      skip();
      return true;
    });
    return () => back.remove();
  });
  const choose = (next: Choice) => {
    onLeads(next === "other" ? null : next);
    if (next === choice) return;
    player.close();
    setChoice(next);
    setArriving(false);
    setStill(false);
  };
  const seeExample = <Button testID="opening-example" variant="link" title={t("opening.example")} onPress={leave(() => onExample(row.id))} />;
  return (
    <View testID="opening" onTouchStart={() => setStill(true)} style={[styles.flex, { backgroundColor: theme.bg, paddingTop: insets.top }]}>
      <TopBar>
        <Pressable testID="opening-skip" accessibilityRole="button" onPress={skip} style={styles.skip}>
          <Text style={[type.bodySmall, type.strong, { color: theme.text2 }]}>{t("opening.skip")}</Text>
        </Pressable>
      </TopBar>
      <BannerSpacer />
      <ScrollView
        style={styles.flex}
        onLayout={(e) => {
          const screen = e.nativeEvent.layout.height;
          setHeight((h) => ({ ...h, screen }));
        }}
        onContentSizeChange={(_, page) => setHeight((h) => ({ ...h, page }))}
        contentContainerStyle={[styles.page, short ? styles.shortPage : null, { maxWidth }]}
      >
        <View style={styles.intro}>
          <Text ref={headline} accessibilityRole="header" style={[short ? type.title : type.display, { color: theme.text }]}>
            {t("opening.title")}
          </Text>
          <Text style={[type.body, { color: theme.text2 }]}>{t("opening.sub")}</Text>
        </View>
        <View style={styles.question}>
          <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("opening.ask")}</Text>
          <View style={styles.choices}>
            {CHOICES.map((c) => (
              <Chip key={c} testID={`opening-${c}`} label={t(`opening.${c}`)} on={c === choice} onPress={() => choose(c)} />
            ))}
          </View>
        </View>
        <Spoken key={choice} example={example} plain={choice === "other"} player={player} arriving={arriving} still={still} short={short} />
        {large ? seeExample : null}
      </ScrollView>
      <View style={[styles.footer, { borderTopColor: height.page > height.screen + 1 ? theme.border : "transparent", paddingBottom: insets.bottom + 12 }]}>
        <Actions>
          <Button testID="opening-dictate" title={t("opening.dictate")} onPress={leave(onDictate)} />
          {large ? null : seeExample}
        </Actions>
      </View>
    </View>
  );
}

interface SpokenProps {
  example: Example;
  /** Shown as clean text, not as part of a document. */
  plain: boolean;
  player: ItemPlayer;
  arriving: boolean;
  /** Everything in its place at once. */
  still: boolean;
  short: boolean;
}

function Spoken({ example, plain, player, arriving, still, short }: SpokenProps) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const { playing, positionMs } = useSyncExternalStore(player.subscribe, player.getState);
  const { before, dropped, after, written, check, section, startMs, endMs } = useMemo(() => openingOf(example), [example]);
  const { struck, shown } = useReveal(arriving ? ARRIVAL_MS : CHOICE_MS, still);
  const { form } = example;
  const made = useWriter().kind !== "none" && !plain;
  const label = made ? [t(`form.${form}`), ...(section ? [t(section === "other" ? "form.other" : `form.${form}.${section}`)] : [])] : [t("form.clean")];
  const aloud = `${t("item.asSpoken")}: ${before}${dropped}${after} ${label.join(", ")}: ${written} ${check ? t("item.form.check") : ""}`;
  const chosen = useRef(arriving ? null : aloud);
  useEffect(() => {
    if (chosen.current) AccessibilityInfo.announceForAccessibility(chosen.current);
  }, []);
  const over = playing && positionMs >= endMs;
  useEffect(() => {
    if (over) player.close();
  }, [over, player]);
  const play = () => (playing ? player.close() : player.play(startMs));
  return (
    <View style={[shellStyles.card, short ? styles.shortCard : styles.card, { borderColor: theme.border, backgroundColor: theme.surface1 }]}>
      <View style={styles.said}>
        <PlayButton testID="opening-play" playing={playing} onPress={play} />
        <View accessible accessibilityLabel={aloud} style={[styles.quote, { borderLeftColor: playing ? theme.accent : theme.border }]}>
          {short ? null : <Text style={[type.mono, { color: playing ? theme.accent : theme.text3 }]}>{t("item.asSpoken")}</Text>}
          <Text style={[type.bodySmall, { color: playing ? theme.text : theme.text2 }]}>
            {before}
            <Text style={struck ? [styles.struck, { color: theme.text3 }] : null}>{dropped}</Text>
            {after}
          </Text>
        </View>
      </View>
      <View style={[styles.hairline, { backgroundColor: theme.border }]} />
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.written}>
        <MonoLabel style={styles.label}>{label.join(" · ")}</MonoLabel>
        <Animated.View style={[styles.written, { opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }]}>
          <Text testID="opening-written" style={[type.body, { color: theme.text }]}>
            {written}
          </Text>
          {check ? <CheckTag id="opening" onPress={play} /> : null}
        </Animated.View>
      </View>
    </View>
  );
}

/** First the words that were taken back are struck out, then what is written of the rest comes in. */
function useReveal(afterMs: number, still: boolean): { struck: boolean; shown: Animated.Value } {
  const [shown] = useState(() => new Animated.Value(0));
  const [struck, setStruck] = useState(false);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => setReduced(!!v))
      .catch(() => undefined);
  }, []);
  const done = still || reduced;
  useEffect(() => {
    if (done) {
      setStruck(true);
      shown.setValue(1);
      return;
    }
    const strike = setTimeout(() => setStruck(true), afterMs);
    const rise = Animated.timing(shown, { toValue: 1, delay: afterMs + STRIKE_MS, duration: motion.sheet, easing: Easing.bezier(...easing.out), useNativeDriver: Platform.OS !== "web" });
    rise.start();
    return () => {
      clearTimeout(strike);
      rise.stop();
    };
  }, [done, afterMs, shown]);
  return { struck, shown };
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  skip: { minHeight: MIN_TOUCH, justifyContent: "center", paddingHorizontal: 8 },
  page: { width: "100%", alignSelf: "center", paddingTop: 24, paddingHorizontal: 16, paddingBottom: 12, gap: 24 },
  shortPage: { paddingTop: 8, paddingBottom: 8, gap: 12 },
  intro: { gap: 8 },
  question: { gap: 2 },
  choices: { flexDirection: "row", flexWrap: "wrap", columnGap: 8 },
  card: { gap: 14 },
  shortCard: { gap: 12 },
  said: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  quote: { flex: 1, borderLeftWidth: 2, paddingLeft: 12, paddingVertical: 4, gap: 2 },
  struck: { textDecorationLine: "line-through" },
  hairline: { height: StyleSheet.hairlineWidth },
  written: { gap: 6 },
  label: { paddingBottom: 4 },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
