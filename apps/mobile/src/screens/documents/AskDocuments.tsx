import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { AppModal } from "../../components/shell/AppModal";
import { useTranslation } from "react-i18next";
import { joinList } from "@inborn/i18n";
import { radius, type Theme } from "@inborn/ui";
import { askedInWords, inWords, isNotFoundReply, fileAsk, groundedCitations, directionOf, planAnswerLength, sumsAsWritten, systemOf, withoutEchoedInstructions, withoutEchoedLabels, withoutStrayMarkers, type Citation, type DocumentRecord, type Message, type Session, type WholeFilePlan } from "@inborn/core";
import { getEngine, loadSession, wasStoppedByGuard } from "../../engine";
import { NULL_MODEL_ID, chipLabel } from "../../lib/models";
import { Citations } from "../../documents/Citations";
import { EmptyModel } from "../../components/chat/EmptyModel";
import { Markdown } from "../../components/chat/Markdown";
import { canCiteMarkers, getLibrary } from "../../documents/library";
import { font } from "../../services/type";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardLift } from "../../lib/keyboard";
import { useOpenSheet } from "../../lib/openSheets";
import { askSheetRoute, readingPagesLine, sheetNotFoundLine, sheetPlainLine, summaryScope } from "../../lib/docsGate";
import { isolateName, nameLine } from "../../lib/fileNames";

export interface AskDocumentsProps {
  docs: DocumentRecord[];
  theme: Theme;
  onClose: () => void;
  /** Dev proofs: ask this at once and report the outcome. */
  autoQuestion?: string;
  onResult?: (r: AskOutcome) => void;
}

export interface AskOutcome {
  question: string;
  answer: string;
  citations: Citation[];
  cited: boolean;
  notFound: boolean;
  retrieveMs: number;
  promptTokens: number;
  generateMs: number;
  tokPerSec: number;
  used: Array<{ doc: string; page: number; cosine: number; bm25: number }>;
}

type Phase = { kind: "idle" } | { kind: "loading" } | { kind: "retrieving" } | { kind: "answering" } | { kind: "done" } | { kind: "error"; error: string };

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * "Ask about selected" (S40) / "Ask this document": one question over the chosen documents, streamed answer,
 * citation chips, "not found" without the model. The Chat screen gets the same pieces through
 * `useDocumentContext`; this sheet exists so the library works on its own.
 */
export function AskDocuments({ docs, theme, onClose, autoQuestion, onResult }: AskDocumentsProps) {
  const { t, i18n } = useTranslation();
  const library = getLibrary();
  const { engine, model } = getEngine();
  const noModel = model.id === NULL_MODEL_ID;
  const session = useRef<Session | null>(null);
  const abort = useRef<AbortController | null>(null);
  const [question, setQuestion] = useState(autoQuestion ?? "");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [answer, setAnswer] = useState("");
  const [citations, setCitations] = useState<{ shown: Citation[]; cited: boolean }>({ shown: [], cited: true });
  const [notFound, setNotFound] = useState<string | null>(null);
  const [readingPages, setReadingPages] = useState<string | null>(null);
  const [plainLine, setPlainLine] = useState<string | null>(null);
  const autoFired = useRef(false);

  const openStorage = () => {
    onClose();
    router.push("/settings/storage");
  };

  /** Round 132: the selected files whole, or section by section with "Reading pages 1–2 of 9…" in the sheet; null once Stop is pressed. */
  const readWhole = async (s: Session, question: string, docIds: string[], system: string, signal: AbortSignal) => {
    try {
      return await library.readWhole(question, {
        docIds,
        nCtx: s.nCtx,
        systemPrompt: system,
        answerLanguage: i18n.language,
        citeMarkers: canCiteMarkers(model.id),
        signal,
        onSection: (_i, section, plan) => setReadingPages(readingPagesLine(t, section, plan.pagesTotal)),
        complete: async (wireMessages, maxTokens) => {
          let out = "";
          for await (const d of engine.generate(s, wireMessages, { reasoning: false, maxTokens, temperature: 0.3 }, signal)) if (d.text) out += d.text;
          return out;
        },
      });
    } finally {
      setReadingPages(null);
    }
  };

  const ask = async (q: string) => {
    const text = q.trim();
    if (!text || noModel || phase.kind === "retrieving" || phase.kind === "answering") return;
    setAnswer("");
    setCitations({ shown: [], cited: true });
    setNotFound(null);
    setReadingPages(null);
    setPlainLine(null);
    const plain = sheetPlainLine(t, text);
    if (plain) {
      setPlainLine(plain);
      setPhase({ kind: "done" });
      onResult?.({ question: text, answer: plain, citations: [], cited: false, notFound: false, retrieveMs: 0, promptTokens: 0, generateMs: 0, tokPerSec: 0, used: [] });
      return;
    }
    const ac = new AbortController();
    abort.current = ac;
    /* Round 132: "summarize this file" reads the files whole, as the chat does; it needs no search. */
    const summary = fileAsk(text) === "summary";
    try {
      setPhase({ kind: "loading" });
      const s = (session.current ??= await loadSession());
      setPhase({ kind: "retrieving" });
      /* F38: a one-line question over documents gets a one-line answer; a wider one keeps room for the passages it must join. */
      const length = planAnswerLength({ text, use: summary ? "summarize" : "documents" });
      const docIds = docs.map((d) => d.id);
      const readStarted = Date.now();
      const whole = summary ? await readWhole(s, text, docIds, length.instruction, ac.signal) : null;
      if (ac.signal.aborted) return setPhase({ kind: "idle" });
      const scope: WholeFilePlan | null = whole?.plan ?? null;
      const { prompt, retrieveMs, overview } = whole
        ? { prompt: whole.prompt, retrieveMs: Date.now() - readStarted, overview: false }
        : await library.ask(text, { docIds, nCtx: s.nCtx, answerLanguage: i18n.language, citeMarkers: canCiteMarkers(model.id), systemPrompt: length.instruction });
      const used = scope
        ? scope.sections.flatMap((sec) => Array.from({ length: sec.to - sec.from + 1 }, (_, i) => ({ doc: library.document(sec.docId)?.name ?? sec.docId, page: sec.from + i, cosine: 0, bm25: 0 })))
        : prompt.used.map((h) => ({ doc: library.document(h.chunk.docId)?.name ?? h.chunk.docId, page: h.chunk.page, cosine: Number(h.cosine.toFixed(3)), bm25: Number(h.bm25.toFixed(2)) }));
      const route = scope ? "answer" : askSheetRoute({ noAnswer: prompt.noAnswer, usedPassages: prompt.used.length });
      if (route === "not-found") {
        const line = sheetNotFoundLine(t, prompt.droppedForBudget);
        setNotFound(line);
        setPhase({ kind: "done" });
        onResult?.({ question: text, answer: line, citations: [], cited: false, notFound: true, retrieveMs, promptTokens: 0, generateMs: 0, tokPerSec: 0, used: [] });
        return;
      }
      setPhase({ kind: "answering" });
      const started = Date.now();
      let reply = "";
      let tps = 0;
      const instructions = systemOf(prompt.messages);
      const asWritten = (text: string) => sumsAsWritten(text, prompt.used.map((h) => h.chunk.text));
      const run = (messages: Message[]) => engine.generate(s, messages, { reasoning: false, maxTokens: length.maxTokens }, ac.signal);
      for await (const d of inWords(run(prompt.messages), () => run(askedInWords(prompt.messages)), () => ac.signal.aborted || wasStoppedByGuard())) {
        if (d.text) {
          reply += d.text;
          setAnswer(asWritten(withoutEchoedLabels(withoutEchoedInstructions(reply, instructions, { streaming: true }), { streaming: true, citations: prompt.citations })));
        }
        if (d.done) tps = d.done.tokPerSec;
      }
      const generateMs = Date.now() - started;
      /* A stopped summary is half of one: the sheet goes back to the question, as it does when Stop lands while reading. */
      if (scope && ac.signal.aborted) {
        setAnswer("");
        return setPhase({ kind: "idle" });
      }
      /* F457: the chips judge the words on screen, so a copied passage header is neither a citation mark nor evidence. */
      reply = asWritten(withoutEchoedLabels(withoutEchoedInstructions(reply, instructions)));
      const isNotFound = !scope && isNotFoundReply(reply);
      const shown = isNotFound ? { shown: [], cited: false } : library.citationsFor(reply, groundedCitations(reply, text, prompt.used, prompt.citations, { overview: !!overview }));
      reply = withoutStrayMarkers(reply, shown.cited ? shown.shown : []);
      if (scope && reply.trim()) reply = `${reply.trimEnd()}\n\n*${summaryScope(t, scope)}*`;
      setNotFound(isNotFound ? t("documents.notFound") : reply.trim() || ac.signal.aborted ? null : t("ask.failed"));
      setAnswer(isNotFound ? "" : reply);
      setCitations(shown);
      setPhase({ kind: "done" });
      onResult?.({ question: text, answer: reply, citations: shown.shown, cited: shown.cited, notFound: isNotFound, retrieveMs, promptTokens: prompt.promptTokens, generateMs, tokPerSec: tps, used });
    } catch (e: unknown) {
      if (summary && ac.signal.aborted) {
        setAnswer("");
        return setPhase({ kind: "idle" });
      }
      const error = errorText(e);
      setPhase({ kind: "error", error });
      onResult?.({ question: text, answer: `ERROR: ${error}`, citations: [], cited: false, notFound: false, retrieveMs: 0, promptTokens: 0, generateMs: 0, tokPerSec: 0, used: [] });
    }
  };

  useEffect(() => {
    if (autoQuestion && !autoFired.current) {
      autoFired.current = true;
      void ask(autoQuestion);
    }
    return () => abort.current?.abort();
  }, []);

  const busy = phase.kind === "loading" || phase.kind === "retrieving" || phase.kind === "answering";
  const names = joinList(i18n.language, docs.map((d) => isolateName(d.name)));
  const insets = useSafeAreaInsets();
  const lift = useKeyboardLift();
  useOpenSheet(true, onClose);
  return (
    <AppModal animationType="slide" onRequestClose={onClose}>
      <View testID="ask-sheet" style={[styles.root, { backgroundColor: theme.bg, paddingBottom: lift || insets.bottom }]}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.headerBtn}>
            <Text style={[styles.headerBtnText, { color: theme.text2 }]}>{t("documents.close")}</Text>
          </Pressable>
          <Text style={[styles.label, { color: theme.text3 }]}>{t("documents.ask.title")}</Text>
          <View style={styles.headerBtn} />
        </View>
        <Text numberOfLines={2} style={[styles.scope, { color: theme.text2 }, nameLine(names)]}>
          {t("documents.ask.scope", { count: docs.length, names })}
        </Text>
        <ScrollView style={styles.answerWrap} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.answerContent}>
          {noModel ? <EmptyModel onGet={openStorage} /> : null}
          {phase.kind === "loading" ? <Text style={[styles.mono, { color: theme.text3 }]}>{t("chat.loading", { model: chipLabel(t, model.id) })}</Text> : null}
          {phase.kind === "retrieving" && readingPages ? (
            <Text testID="ask-reading-pages" style={[styles.mono, { color: theme.text3 }]}>
              {readingPages}
            </Text>
          ) : phase.kind === "retrieving" ? (
            <Text style={[styles.mono, { color: theme.text3 }]}>{t("documents.ask.searching")}</Text>
          ) : null}
          {phase.kind === "error" ? <Text style={[styles.body, { color: theme.danger }]}>{t(`documents.error.${phase.error}`, { defaultValue: phase.error })}</Text> : null}
          {notFound ? (
            <Text testID="ask-not-found" style={[styles.body, { color: theme.text }]}>
              {notFound}
            </Text>
          ) : null}
          {plainLine ? (
            <Text testID="ask-plain" style={[styles.body, { color: theme.text }]}>
              {plainLine}
            </Text>
          ) : null}
          {answer ? (
            <View style={styles.assistant}>
              <Text style={[styles.label, { color: theme.text3 }]}>{t("chat.modelLabel")}</Text>
              <Markdown testID="ask-answer" source={answer} direction={directionOf(answer)} caret={phase.kind === "answering"} />
            </View>
          ) : null}
          {phase.kind === "done" && !notFound ? <Citations citations={citations.shown} cited={citations.cited} /> : null}
        </ScrollView>
        <View style={[styles.composer, { backgroundColor: theme.well, borderColor: theme.border }]}>
          <TextInput
            testID="ask-input"
            value={question}
            onChangeText={setQuestion}
            placeholder={t("documents.ask.placeholder")}
            placeholderTextColor={theme.text3}
            style={[styles.input, { color: theme.text }]}
            onSubmitEditing={() => void ask(question)}
            editable={!busy && !noModel}
          />
          {busy ? (
            <Pressable testID="ask-stop" accessibilityRole="button" onPress={() => abort.current?.abort()} style={[styles.btn, { backgroundColor: theme.danger }]}>
              <Text style={[styles.stopText, { color: theme.onDanger }]}>{t("chat.stop")}</Text>
            </Pressable>
          ) : (
            <Pressable testID="ask-send" accessibilityRole="button" onPress={() => void ask(question)} style={[styles.btn, { backgroundColor: theme.ctaFill }]}>
              <Text style={[styles.sendGlyph, { color: theme.ctaText }]}>↑</Text>
            </Pressable>
          )}
        </View>
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingTop: 48 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, height: 44 },
  headerBtn: { minWidth: 60, height: 44, justifyContent: "center" },
  headerBtnText: { ...font("sans"), fontSize: 16 },
  label: { ...font("mono", "500"), fontSize: 11, letterSpacing: 0.9, textTransform: "uppercase" },
  scope: { ...font("sans"), fontSize: 13, paddingHorizontal: 16, paddingBottom: 8 },
  answerWrap: { flex: 1 },
  answerContent: { padding: 16, gap: 12 },
  assistant: { gap: 4 },
  body: { ...font("sans"), fontSize: 16, lineHeight: 25 },
  mono: { ...font("mono"), fontSize: 12, letterSpacing: 0.5 },
  composer: { flexDirection: "row", alignItems: "center", margin: 12, borderWidth: 1, borderRadius: radius.card, paddingLeft: 12 },
  input: { flex: 1, ...font("sans"), fontSize: 16, minHeight: 44, paddingVertical: 10 },
  btn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", margin: 4 },
  stopText: { ...font("sans", "500"), fontSize: 12 },
  sendGlyph: { fontSize: 18 },
});
