import { useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useIsFocused } from "expo-router";
import { SAFETY_BASELINE, type Message, type Session } from "@inborn/core";
import { Icon, radius } from "@inborn/ui";
import { useTheme } from "../../services/theme";
import { useAppServices } from "../../services/AppServices";
import { loadSession } from "../../engine";
import { openAirplaneSettings, useConnectivity } from "../../proof/connectivity";
import { Screen } from "../../components/shell/Screen";
import { Seal } from "../../components/Seal";
import { Button, MonoLabel, shellStyles } from "../../components/shell/primitives";
import { Markdown } from "../../components/chat/Markdown";
import { font, useType } from "../../services/type";
import { chipLabel } from "../../lib/models";
import { offlineKey } from "../../lib/offlineWording";
import { useRecordings } from "../../recordings";
import { useWriter } from "../../recordings/useWriter";
import { RecordSheet } from "../home/RecordSheet";
import { useRecord } from "../home/useRecord";

type Phase = "idle" | "loading" | "streaming" | "done" | "error";
/* S03 shows one short plain line ("391."); tables and lists belong to the chat, not the proof. */
const AIRPLANE_SYSTEM = `${SAFETY_BASELINE} Answer in one or two short sentences of plain text: no Markdown, no tables, no lists.`;

interface Props {
  onDone: () => void;
  doneLabel: string;
}

/** S03: the user cuts the network with their own hands and watches the work get done anyway, and nothing sent. */
export function AirplaneTest(props: Props) {
  return Platform.OS === "web" ? <ByQuestion {...props} /> : <OnPhone {...props} />;
}

/** A question is the better test, and it needs the model; dictation works from the first minute. */
function OnPhone(props: Props) {
  const [ready] = useState(useWriter().kind === "ready");
  return ready ? <ByQuestion {...props} /> : <ByVoice {...props} />;
}

function ByVoice({ onDone, doneLabel }: Props) {
  const type = useType();
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { state } = useRecordings();
  const flow = useRecord(null);
  const inFront = useIsFocused();
  const traffic = useTraffic();
  const [opened] = useState(Date.now);
  const written = !!state?.recordings.some((r) => r.origin === "dictation" && r.createdAt >= opened && r.transcribedMs > 0 && r.id !== state.live?.id);
  const dictate = () => {
    traffic.begin();
    flow.begin("dictation");
  };
  return (
    <Steps
      traffic={traffic}
      why="airplane.why"
      done={written}
      footer={written ? <Button testID="airplane-saw-it" title={doneLabel} onPress={onDone} /> : <Button testID="airplane-dictate" title={t("home.dictate")} onPress={dictate} />}
      second={<Text style={[type.body, { color: theme.text }]}>{t("airplane.step2.dictate")}</Text>}
    >
      <RecordSheet flow={flow} visible={inFront} />
    </Steps>
  );
}

function ByQuestion({ onDone, doneLabel }: Props) {
  const type = useType();
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { engine } = useAppServices();
  const traffic = useTraffic();
  const [question, setQuestion] = useState(() => t("airplane.example"));
  const [answer, setAnswer] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const session = useRef<Session | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const ask = async () => {
    const text = question.trim();
    if (!text || phase === "streaming" || phase === "loading") return;
    setAnswer("");
    setError(null);
    setPhase("loading");
    traffic.begin();
    try {
      session.current ??= await loadSession();
      const ac = new AbortController();
      abort.current = ac;
      setPhase("streaming");
      const history: Message[] = [{ role: "system", content: AIRPLANE_SYSTEM }, { role: "user", content: text }];
      let reply = "";
      for await (const d of engine.engine.generate(session.current, history, { reasoning: false, maxTokens: 160 }, ac.signal)) {
        if (d.text) {
          reply += d.text;
          setAnswer(reply);
        }
      }
      setPhase("done");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase("error");
    }
  };

  const busy = phase === "loading" || phase === "streaming";
  return (
    <Steps
      traffic={traffic}
      why={Platform.OS === "web" ? offlineKey("airplane.why") : "airplane.why.ask"}
      done={phase === "done"}
      footer={
        phase === "done" ? (
          <Button testID="airplane-saw-it" title={doneLabel} onPress={onDone} />
        ) : (
          <Button testID="airplane-ask" title={busy ? t("airplane.asking") : t("airplane.ask")} onPress={() => void ask()} disabled={busy || !question.trim()} />
        )
      }
      second={
        <>
          <Text style={[type.body, { color: theme.text }]}>{t("airplane.step2")}</Text>
          <TextInput
            testID="airplane-question"
            value={question}
            onChangeText={setQuestion}
            editable={!busy}
            onSubmitEditing={() => void ask()}
            returnKeyType="send"
            accessibilityLabel={t("airplane.step2")}
            style={[styles.input, { color: theme.text, backgroundColor: theme.well, borderColor: theme.border }]}
          />
        </>
      }
    >
      {phase !== "idle" ? (
        <View testID="airplane-answer" style={styles.answer}>
          <View style={styles.answerHead}>
            <Seal size={20} state={busy ? "generating" : "sealed"} label={t("chat.sealed")} haptics={false} />
            <MonoLabel>{t("chat.modelLabel")}</MonoLabel>
          </View>
          {phase === "loading" ? <Text style={[type.bodySmall, { color: theme.text3 }]}>{t("chat.loading", { model: chipLabel(t, engine.model.id) })}</Text> : null}
          {error ? (
            <Text style={[type.bodySmall, { color: theme.danger }]}>{error}</Text>
          ) : (
            <Markdown source={answer} caret={phase === "streaming"} testID="airplane-answer-text" />
          )}
        </View>
      ) : null}
    </Steps>
  );
}

interface Traffic {
  begin(): void;
  out: number;
}

/** What left since the test was begun. */
function useTraffic(): Traffic {
  const { meter } = useAppServices();
  const start = useRef<number | null>(null);
  return {
    begin: () => void (start.current ??= meter.out),
    out: start.current === null ? 0 : meter.out - start.current,
  };
}

/** What the end of the test may say: only what this device measured or saw. */
function useVerdict(outSince: number): string | null {
  const { meter } = useAppServices();
  const { offline } = useConnectivity();
  const wasOffline = useRef(offline);
  useEffect(() => {
    if (offline) wasOffline.current = true;
  }, [offline]);
  if (offline) return offlineKey("airplane.keepIt");
  if (meter.measured) return outSince === 0 ? offlineKey("airplane.stillZero") : null;
  if (!wasOffline.current) return null;
  return Platform.OS === "web" ? "airplane.stillZeroOffline" : "airplane.back";
}

function Steps({ traffic, why, done, footer, second, children }: { traffic: Traffic; why: string; done: boolean; footer: ReactNode; second: ReactNode; children?: ReactNode }) {
  const type = useType();
  const { t } = useTranslation();
  const { theme } = useTheme();
  const net = useConnectivity();
  const verdict = useVerdict(traffic.out);
  const card = [shellStyles.card, { borderColor: theme.border, backgroundColor: theme.surface1 }];
  return (
    <Screen header={{ back: true }} mesh testID="airplane-test" footer={footer}>
      <Text accessibilityRole="header" style={[type.title, { color: theme.text }]}>
        {t("airplane.title")}
      </Text>
      {/* The reason, before the instruction: the old screen asked for Airplane Mode without ever saying why (F122). */}
      <Text testID="airplane-why" style={[type.body, { color: theme.text2 }]}>
        {t(why)}
      </Text>
      {/* Each numbered step is its own card, so step 1 stops reading like the tail of the screen before it (F122). */}
      <View testID="airplane-step-1" style={card}>
        <View style={styles.step}>
          <Text style={[type.body, styles.grow, { color: theme.text }]}>{t(offlineKey("airplane.step1"))}</Text>
          <Pressable
            testID="airplane-indicator"
            accessibilityRole="button"
            onPress={() => void openAirplaneSettings()}
            style={[styles.pill, { borderColor: net.offline ? theme.sealed : theme.border, backgroundColor: theme.surface2 }]}
          >
            <Icon name="plane" size={14} color={net.offline ? theme.sealed : theme.text2} />
            <MonoLabel color={net.offline ? theme.sealed : theme.text2}>{net.offline ? t(offlineKey("airplane.on")) : t(offlineKey("airplane.off"))}</MonoLabel>
          </Pressable>
        </View>
        <Text style={[type.bodySmall, { color: theme.text3 }]}>
          {Platform.OS === "ios" ? t("airplane.hint.ios") : Platform.OS === "android" ? t("airplane.hint.android") : t("airplane.hint.web")}
        </Text>
      </View>
      <View testID="airplane-step-2" style={card}>
        {second}
      </View>
      {children}
      {done && verdict ? (
        <Text testID="airplane-verdict" style={[type.bodySmall, { color: net.offline ? theme.sealed : theme.text2 }]}>
          {t(verdict)}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
  pill: { minHeight: 48, paddingHorizontal: 12, justifyContent: "center", borderWidth: 1, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", gap: 6 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: radius.control, paddingHorizontal: 14, ...font("sans"), fontSize: 16 },
  answer: { gap: 6, paddingTop: 4 },
  answerHead: { flexDirection: "row", alignItems: "center", gap: 8 },
});
