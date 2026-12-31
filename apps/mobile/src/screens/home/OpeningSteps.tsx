import { useEffect, useRef } from "react";
import { AccessibilityInfo, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import { Icon, type IconName } from "@inborn/ui";
import { ProofRing } from "../../components/ProofRing";
import { ProofRows } from "../../components/ProofRows";
import { shellStyles } from "../../components/shell/primitives";
import { readsPhotos } from "../../documents/extract";
import { deviceNoun } from "../../lib/deviceNoun";
import { useLargeText, useTheme } from "../../lib/theme";
import { useContentMaxWidth } from "../../lib/useLayout";
import { meterKind } from "../../proof/meterSource";
import type { WriterView } from "../../recordings/useWriter";
import { useAppServices } from "../../services/AppServices";
import { font, useType } from "../../services/type";
import { FIRSTS, type First } from "./first";
import { ModelCard } from "./ModelCard";
import { PickRow } from "./PickRow";

/* Under this height the type steps down: the whole first page has to be seen at once. */
const SHORT_WINDOW = 700;
const useShort = () => useWindowDimensions().height < SHORT_WINDOW;

const GETS: readonly { icon: IconName; key: string }[] = [
  { icon: "message", key: "opening.get.ask" },
  { icon: "mic", key: "opening.get.talk" },
  { icon: "folder", key: "opening.get.order" },
  { icon: "file", key: "opening.get.compare" },
];

/** What one gets. `moved`: come back to by a tap, so a screen reader starts from its headline. */
export function Gets({ moved }: { moved: boolean }) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const short = useShort();
  return (
    <View style={[styles.page, { maxWidth: useContentMaxWidth(), paddingTop: short ? 8 : 12, gap: short ? 12 : 16 }]}>
      <View style={styles.gap8}>
        <Headline text={t(meterKind() === "counter" ? "opening.title.never" : "opening.title.stays", { device: deviceNoun() })} moved={moved} />
        <Text style={[type.body, { color: theme.text2 }]}>{t("opening.sub")}</Text>
      </View>
      <PaperExample />
      <View style={styles.gets}>
        {GETS.map(({ icon, key }) => (
          <View key={key} style={styles.get}>
            <View style={[styles.tile, { backgroundColor: theme.ctaTint }]}>
              <Icon name={icon} size={18} color={theme.sealed} />
            </View>
            <Text style={[type.bodySmall, font("sans", "500"), styles.flex, { color: theme.text }]}>{t(key)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** A question to a paper, its answer and the paper's own line. */
function PaperExample() {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const large = useLargeText();
  const [question, answer, place, line] = [t("opening.example.question"), t("opening.example.answer"), t("opening.example.place"), t("opening.example.line")];
  return (
    <View accessible accessibilityLabel={`${t("home.example")}. ${question} ${answer} ${place}. ${line}`} style={[shellStyles.card, styles.example, { borderColor: theme.border, backgroundColor: theme.surface1 }]}>
      <View style={large ? styles.gap8 : styles.asked}>
        <Text style={[type.caption, styles.label, { color: theme.text3 }]}>{t("home.example")}</Text>
        <View style={[styles.bubble, large ? null : styles.bubbleSide, { backgroundColor: theme.ctaTint }]}>
          <Text style={[type.bodySmall, { color: theme.text }]}>{question}</Text>
        </View>
      </View>
      <Text style={[type.body, type.strong, { color: theme.text }]}>{answer}</Text>
      <View style={[styles.source, { borderLeftColor: theme.accent }]}>
        <Text style={[type.mono, { color: theme.accent }]}>{place}</Text>
        <Text style={[type.bodySmall, { color: theme.text2 }]}>{line}</Text>
      </View>
    </View>
  );
}

/** How to check it without taking our word. */
export function Check({ modelHere }: { modelHere: boolean }) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const { reading } = useAppServices();
  const short = useShort();
  return (
    <View style={[styles.page, styles.under, { maxWidth: useContentMaxWidth(), gap: short ? 12 : 16 }]}>
      <View style={styles.gap4}>
        <Headline text={t("proof.check")} moved />
        <Text style={[type.body, { color: theme.text2 }]}>{t("proof.check.sub")}</Text>
      </View>
      <View style={styles.reading}>
        <ProofRing testID="opening-ring" size={short ? 120 : 160} reading={reading} opening />
        {meterKind() === "counter" && reading.sent !== null ? <Text style={[type.bodySmall, styles.centre, { color: theme.text2 }]}>{t("proof.everyAnswer")}</Text> : null}
      </View>
      <ProofRows modelHere={modelHere} opening />
    </View>
  );
}

/** What to begin with, and the file it needs. */
export function Begin({ first, onPick, writer }: { first: First; onPick: (first: First) => void; writer: WriterView }) {
  const { t } = useTranslation();
  const ready = writer.kind === "ready";
  const rows: Record<First, { icon: IconName; line: string }> = {
    ask: { icon: "message", line: t(ready ? "opening.first.ask.ready" : "opening.first.ask.wait") },
    paper: { icon: readsPhotos() ? "camera" : "file", line: t("opening.first.paper.sub") },
    talk: { icon: "mic", line: t(ready ? "opening.first.talk.ready" : "opening.first.talk.wait") },
  };
  return (
    <View style={[styles.page, styles.under, { maxWidth: useContentMaxWidth(), gap: 20 }]}>
      <Headline text={t("opening.first.title")} moved />
      <View accessibilityRole="radiogroup" style={styles.gap10}>
        {FIRSTS.map((id) => (
          <PickRow key={id} testID={`opening-first-${id}`} icon={rows[id].icon} title={t(`opening.first.${id}`)} line={rows[id].line} on={first === id} onPress={() => onPick(id)} />
        ))}
      </View>
      <ModelCard testID="opening-model" writer={writer} place="opening" />
    </View>
  );
}

function Headline({ text, moved }: { text: string; moved: boolean }) {
  const theme = useTheme();
  const type = useType();
  const ref = useRef<Text>(null);
  const short = useShort();
  useEffect(() => {
    if (moved && ref.current) AccessibilityInfo.sendAccessibilityEvent(ref.current, "focus");
  }, [moved]);
  return (
    <Text ref={ref} accessibilityRole="header" style={[short ? type.title : type.display, { color: theme.text }]}>
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { width: "100%", alignSelf: "center", paddingHorizontal: 16, paddingBottom: 12 },
  under: { paddingTop: 4 },
  gap4: { gap: 4 },
  gap8: { gap: 8 },
  gap10: { gap: 10 },
  example: { padding: 14, gap: 10 },
  label: { flexShrink: 0 },
  asked: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
  bubble: { borderRadius: 14, borderBottomEndRadius: 4, paddingVertical: 8, paddingHorizontal: 12 },
  bubbleSide: { flexShrink: 1, maxWidth: "85%" },
  source: { borderLeftWidth: 2, paddingLeft: 12, paddingVertical: 4, gap: 2 },
  gets: { gap: 6 },
  get: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 32 },
  tile: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  reading: { alignItems: "center", gap: 10, paddingVertical: 4 },
  centre: { textAlign: "center" },
});
