import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type { AskedLine } from "@inborn/core";
import { Icon, MIN_TOUCH, radius } from "@inborn/ui";
import { SafetyCard } from "../../components/chat/SafetyCard";
import { SentLine } from "../../components/SentLine";
import { Sheet, SheetItem } from "../../components/chat/Sheet";
import { shape } from "../../components/chat/styles";
import { Button, ctaColors } from "../../components/shell/primitives";
import { useTheme } from "../../lib/theme";
import type { RecordingsService } from "../../recordings/service";
import { useWriter } from "../../recordings/useWriter";
import { useAppServices } from "../../services/AppServices";
import { useType } from "../../services/type";
import { writesSlowly } from "../../vault/device";
import { Quote } from "../item/Quote";
import { WriterCard } from "../item/WriterCard";
import { useAsk, type Asked } from "./useAsk";

/** What the questions are about: one recording, one paper, one folder, or everything that was kept. */
export type AskScope = "talk" | "paper" | "folder" | "all";

const EXAMPLES: Record<AskScope, readonly string[]> = {
  talk: ["ask.example.decided", "ask.example.mine", "ask.example.dates"],
  paper: ["ask.example.want", "ask.example.when", "ask.example.cost"],
  folder: ["ask.example.decided", "ask.example.mine", "ask.example.dates"],
  all: ["ask.example.decided", "ask.example.mine", "ask.example.dates"],
};

const TITLES: Record<AskScope, string> = { talk: "ask.title", paper: "ask.title", folder: "folder.ask", all: "ask.all.title" };

interface Props {
  visible: boolean;
  onClose: () => void;
  service: RecordingsService;
  ids: readonly string[];
  scope: AskScope;
  place: (line: AskedLine, first: boolean) => string;
  /** The item a line is from, where the answer may stand on several. */
  from?: (line: AskedLine) => string;
  onSource: (line: AskedLine) => void;
}

/** A question about what was kept. Stays mounted while closed, so an answer is still there after its line was played. */
export function AskSheet({ visible, onClose, service, ids, scope, place, from, onSource }: Props) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const writer = useWriter();
  const { entries, ask, stop, busy } = useAsk(service, ids, visible && writer.kind === "ready", scope === "paper" && writer.kind === "ready");
  const router = useRouter();
  const { reading } = useAppServices();
  const [text, setText] = useState("");
  const openProof = () => {
    onClose();
    router.push("/proof");
  };
  const send = (question: string) => {
    if (!question.trim() || busy) return;
    setText("");
    ask(question.trim());
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={t(TITLES[scope])} testID="ask-sheet">
      {writer.kind !== "ready" ? (
        <View style={styles.body}>
          <WriterCard view={writer} title={t("ask.writer")} arriving={t("ask.arriving")} />
        </View>
      ) : (
        <View style={styles.body}>
          <View style={[shape.field, styles.field, { backgroundColor: theme.well, borderColor: theme.border }]}>
            <TextInput
              testID="ask-input"
              value={text}
              onChangeText={setText}
              onSubmitEditing={() => send(text)}
              submitBehavior="submit"
              returnKeyType="send"
              multiline
              placeholder={t("ask.placeholder")}
              placeholderTextColor={theme.text3}
              accessibilityLabel={t("ask.placeholder")}
              style={[type.body, styles.input, { color: theme.text }]}
            />
            {busy ? (
              <Round testID="ask-stop" icon="stop" label={t("recorder.stop")} onPress={stop} />
            ) : (
              <Round testID="ask-send" icon="arrowUp" label={t("ask.send")} disabled={!text.trim()} onPress={() => send(text)} />
            )}
          </View>
          {entries.length ? (
            entries.map((e, i) => <Answer key={e.key} entry={e} slow={writesSlowly()} newest={i === 0} downloading={reading.fetching} onProof={openProof} scope={scope} place={place} from={from} onSource={onSource} onRetry={() => send(e.question)} />)
          ) : (
            <View style={styles.examples}>
              {EXAMPLES[scope].map((key) => (
                <SheetItem key={key} testID={key} label={t(key)} onPress={() => send(t(key))} />
              ))}
            </View>
          )}
          {entries.some((e) => e.state === "done") ? <Text style={[type.caption, { color: theme.text3 }]}>{`${t("ask.notice")} ${t("ask.notSaved")}`}</Text> : null}
        </View>
      )}
    </Sheet>
  );
}

interface AnswerProps extends Pick<Props, "scope" | "place" | "from" | "onSource"> {
  entry: Asked;
  slow: boolean;
  newest: boolean;
  downloading: boolean;
  onProof: () => void;
  onRetry: () => void;
}

function Answer({ entry, slow, newest, downloading, onProof, scope, place, from, onSource, onRetry }: AnswerProps) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const [careSeen, setCareSeen] = useState(false);
  const { state, text, sources, care } = entry;
  const said = state === "none" ? t(`ask.none.${scope}`) : state === "thanks" ? t("ask.thanks") : state === "failed" ? t("ask.failed") : state === "replaced" ? t("chat.familySafe.replaced") : text || t("ask.writing");
  return (
    <View testID="ask-answer" style={styles.answer}>
      {care && !careSeen ? <SafetyCard resources={care} onDismiss={() => setCareSeen(true)} /> : null}
      <Text style={[type.bodySmall, type.strong, { color: theme.text2 }]}>{entry.question}</Text>
      <Text selectable aria-live="polite" style={[type.body, { color: text ? theme.text : theme.text2 }]}>
        {said}
      </Text>
      {slow && state === "writing" && !text ? <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("item.status.slow")}</Text> : null}
      {entry.talk ? (
        <Text testID="ask-voices" style={[type.bodySmall, { color: theme.text2 }]}>
          {t("ask.voices")}
        </Text>
      ) : null}
      {sources.map((l, i) => (
        <Quote key={`${l.recordingId}-${l.no}`} testID={`source-${l.no}`} text={l.text} place={place(l, i === 0)} from={from?.(l)} active={i === 0} onPress={() => onSource(l)} />
      ))}
      {state === "done" && !sources.length ? (
        <Text testID="ask-no-source" style={[type.bodySmall, { color: theme.text2 }]}>
          {t("ask.noSource")}
        </Text>
      ) : null}
      {state === "writing" || state === "done" ? (
        <View style={styles.sent}>
          <SentLine sent={entry.sent} live={state === "writing"} newest={newest} downloading={downloading} onOpen={onProof} />
        </View>
      ) : null}
      {state === "failed" ? <Button testID="ask-retry" variant="secondary" title={t("vault.retry")} onPress={onRetry} /> : null}
    </View>
  );
}

function Round({ icon, label, onPress, disabled, testID }: { icon: "stop" | "arrowUp"; label: string; onPress: () => void; disabled?: boolean; testID: string }) {
  const cta = ctaColors(useTheme(), disabled);
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} hitSlop={4} style={[styles.round, { backgroundColor: cta.fill, borderColor: cta.edge }]}>
      <Icon name={icon} size={18} color={cta.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 12, gap: 20, paddingBottom: 8 },
  field: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  input: { flex: 1, minHeight: 36, maxHeight: 120, paddingVertical: 6 },
  round: { width: MIN_TOUCH - 8, height: MIN_TOUCH - 8, borderRadius: radius.pill, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  examples: { marginHorizontal: -12 },
  answer: { gap: 10 },
  sent: { marginTop: -4 },
});
