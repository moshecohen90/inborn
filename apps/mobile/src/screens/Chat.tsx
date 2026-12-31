import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { AccessibilityInfo, AppState, FlatList, Keyboard, Linking, Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type TextInput } from "react-native";
import { useFocusEffect, useIsFocused, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getLocales } from "expo-localization";
import { Icon, compactChrome, sealMark } from "@inborn/ui";
import {
  isNotFoundReply,
  fileAsk,
  plainChatKind,
  type WholeFilePlan,
  groundedCitations,
  inheritedCitations,
  inWords,
  askedInWords,
  withoutEchoedLabels,
  withoutEchoedRules,
  sumsAsWritten,
  systemOf,
  withoutStrayMarkers,
  type RetrievalHit,
  buildPrompt,
  calibrate,
  followUpWindow,
  reworkedAnswer,
  replyReserve,
  crisisNumbersIn,
  helpResources,
  detectCrisis,
  withoutAppAnswers,
  withoutCrisisNumbers,
  continuationSeparator,
  continueRequest,
  prefillText,
  describeLoopCut,
  describeLoopRetry,
  guardLoops,
  CONTINUE_INSTRUCTION,
  LOOP_RETRY,
  answerLanguage,
  languageHint,
  detectUse,
  findModel,
  BUNDLED_MANIFEST,
  markdownToText,
  planAnswerLength,
  turnSystemPrompt,
  screenText,
  titleFromFirstMessage,
  type Chat as ChatRecord,
  type ChatMessage,
  type ChatStore,
  type Citation,
  type CrisisResource,
  type Message,
  type QuickActionId,
  type ReportInput,
  type SafetyMark,
  type Session,
  type SharePayload,
  type StoppedBy,
  type Usage,
  reportText,
  type ContinueFrom,
  type Delta,
  type GenOpts,
  type LoopHit,
  isNoSpaceError,
  selfQuestionMatch,
  liveDataQuestionMatch,
} from "@inborn/core";
import { i18next, isAppDecline, offlineAnswer, selfAnswer } from "@inborn/i18n";
import { getEngine, loadSession, wasStoppedByGuard } from "../engine";
import { writeDevResult } from "../adapters/devModel";
import { File, Paths } from "expo-file-system";
import { devVoiceRecord } from "../voice/devLive";
import { DEV_AUTOVOICE, DEV_AUTOVOICE_DICTATE, DEV_AUTOVOICE_TTS, getWhisper, isSpeaking, speak, stopSpeaking, useDictation } from "../voice";
import { pickPhoto } from "../images";
import { flushQueued, planSend } from "../images/intake";
import { Seal, type SealState } from "../components/Seal";
import { AssistantMessage, type AssistantRow } from "../components/chat/AssistantMessage";
import { UserMessage } from "../components/chat/UserMessage";
import { ChatStart } from "../components/chat/ChatStart";
import { Composer, type ComposerLine } from "../components/chat/Composer";
import { chatBlockedByStorage, reportStorageFull } from "../services/storageFull";
import { AttachSheet } from "../components/chat/AttachSheet";
import { pickIntoLibrary, type PickOutcome } from "../documents";
import { ChromeBar, FloatingToolbar, liquidGlass } from "../components/shell/NativeChrome";
import { BannerSpacer } from "../components/shell/bannerInset";
import { isDictatedSend } from "../lib/dictatedDraft";
import { listClipping } from "../lib/listClipping";
import { emptyTurn, silenced } from "../lib/emptyAnswer";
import { noteGenerationEnded } from "../lib/pausedTurn";
import { PartialAnswerSaver } from "../lib/partialAnswer";
import { EmptyModel } from "../components/chat/EmptyModel";
import { useModelLine } from "../components/chat/modelLine";
import { claimsFileContent, planDocsTurn, readingPagesLine, summaryScope } from "../lib/docsGate";
import { dismissAfterSend } from "../lib/keyboardDismiss";
import { readsPhotos } from "../documents/extract";
import { deleteFile } from "../documents/files";
import { canCiteMarkers } from "../documents/library";
import { ReportSheet } from "../components/chat/ReportSheet";
import { SafetyCard } from "../components/chat/SafetyCard";
import { Sheet, SheetItem } from "../components/chat/Sheet";
import { QuickActionsSheet } from "../components/chat/QuickActionsSheet";
import { finishProcessText } from "../share";
import { shape } from "../components/chat/styles";
import { useType } from "../services/type";
import { copyText } from "../lib/clipboard";
import { shareFile } from "../lib/share";
import { noteAnswerCost } from "../lib/lastAnswer";
import { countSent, sentInAll } from "../proof/countSent";
import { NULL_MODEL_ID, chipLabel, describeLoad } from "../lib/models";
import { getVault } from "../vault/store";
import { GET_APP_URL } from "../web/links";
import { useShortcut } from "../lib/shortcuts";
import { COLUMN_WIDTH } from "../lib/layout";
import { setSidebarOpen, useSidebarOpen } from "../lib/sidebar";
import { useWide } from "../lib/useLayout";
import { useKeyboardLift } from "../lib/keyboard";
import { composerInset, scrollListToEnd } from "../lib/listEnd";
import { useFontScale, useTheme } from "../lib/theme";
import { afterSheetClose } from "../lib/sheetHandover";
import { sharedName, useDocumentContext, useDocuments } from "../documents";
import { addToDraft, drafts } from "../lib/drafts";
import { deviceNoun } from "../lib/deviceNoun";
import { useAppServices } from "../services/AppServices";
import { useUpdateHold } from "../web/updateHold";
import { isolateName, nameLine } from "../lib/fileNames";

type Row = AssistantRow;
type Status = { kind: "loading" } | { kind: "ready" } | { kind: "error"; error: string; missing?: boolean };

/* Headless device runs (USB, nothing can tap the screen): bundling with EXPO_PUBLIC_AUTOPROMPT=1 sends one prompt 2 s after the model loads and writes the numbers to Documents/dev-run.json; any other value is sent verbatim (emulators cannot type non-ASCII). Store builds never set it. */
const AUTOPROMPT_ENV = process.env.EXPO_PUBLIC_AUTOPROMPT ?? "";
const AUTOPROMPT = AUTOPROMPT_ENV === "1" ? "Explain in about 150 words why the sky is blue." : AUTOPROMPT_ENV.length > 1 && AUTOPROMPT_ENV !== "file" ? AUTOPROMPT_ENV : null;
/* EXPO_PUBLIC_AUTOPROMPT=file: a phone whose touch input adb cannot reach (OnePlus 6T) takes each prompt from Documents/dev-prompt.txt instead; the file is consumed once submitted. */
const AUTOPROMPT_FILE = AUTOPROMPT_ENV === "file" ? "dev-prompt.txt" : null;
const DEV_RESULTS = AUTOPROMPT !== null || AUTOPROMPT_FILE !== null || DEV_AUTOVOICE_DICTATE;
/* QA: every answer streams nothing, the "prompt_n 1, 0 tokens" failure of build 38. */
const DEV_EMPTY_ANSWER = process.env.EXPO_PUBLIC_DEV_EMPTY_ANSWER === "1";
/** Product ceiling for finishing a reply after the app goes to the background (§10.3 #21). */
const BACKGROUND_GRACE_MS = 15_000;
const NOTICE_KEY = "notice.canBeWrong";
/** How long after a stream ends the list still follows late-measured cells (the sources under an answer). */
const SETTLE_MS = 1500;

export interface ChatProps {
  store: ChatStore;
  /** Null until the first message creates the chat. */
  chatId: string | null;
  onOpenChats: () => void;
  /** The way back to the recordings, where those are the first screen. */
  onHome?: () => void;
  /** True until the field has taken the keyboard once. */
  focusOnOpen?: RefObject<boolean>;
  onChatCreated: (chatId: string) => void;
  /** Desktop menu / hardware keyboard (§14.4): ⌘N lands here when this screen is the one in front. */
  onNewChat?: () => void;
  /** Settings › Storage, where a phone or a computer with no model gets one. */
  onOpenStorage?: () => void;
  /** §7.8 advice card "Switch": the vault's default changes and this chat remounts on the new model. */
  onSwitchModel?: (id: string) => void;
  /** The shell's seal state ("loading" while the first model pack is still arriving, §8.8). */
  sealState?: SealState;
  sealProgress?: number;
  /** Text or files another app shared in (§7.7): opens the quick-action sheet / attaches the files once the model is ready. */
  seed?: SharePayload;
  onSeedConsumed?: () => void;
}

const subscribeVault = (listener: () => void) => getVault().subscribe(listener);
const missingSnapshot = () => getVault().missingModel();
const deviceRegion = (): string | undefined => getLocales()[0]?.regionCode ?? undefined;
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const wire = (rows: readonly Row[]): Pick<ChatMessage, "id" | "role" | "content">[] =>
  withoutAppAnswers(
    rows.filter((r) => !r.streaming && !r.error && (r.role !== "assistant" || r.content)).map(({ id, role, content }) => ({ id, role, content })),
    isAppDecline,
  );
const toMessage = ({ role, content }: Pick<ChatMessage, "role" | "content">): Message => ({ role, content });

const two = (n: number): string => String(n).padStart(2, "0");
const photoName = (label: string, at = new Date()): string => `${label} ${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}.${two(at.getMinutes())}.jpg`;

const CONTINUE_PROMPT = CONTINUE_INSTRUCTION;

export function Chat({ store, chatId, onHome, focusOnOpen, onOpenChats, onChatCreated, onNewChat, onOpenStorage, onSwitchModel, sealState, sealProgress, seed, onSeedConsumed }: ChatProps) {
  const type = useType();
  const fontScale = useFontScale();
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const lift = useKeyboardLift();
  /* §11.1 Guideline 1.2 / §11.2 AI-content: family-safe mode, on by default, switched in Settings → Chat. */
  const { prefs, watchSent, reading } = useAppServices();
  const router = useRouter();
  const openProof = useCallback(() => router.push("/proof"), [router]);
  const familySafe = prefs.contentSafety;
  const { engine, model } = getEngine();
  const inputRef = useRef<TextInput | null>(null);
  const focused = useRef(true);
  const session = useRef<Session | null>(null);
  const abort = useRef<AbortController | null>(null);
  const stopReason = useRef<StoppedBy | null>(null);
  const noSpace = useRef(false);
  const chatRef = useRef<string | null>(chatId);
  const list = useRef<FlatList<Row>>(null);
  /* §8.9: on a wide window the sidebar is the chats door and the stream is a centred column; the phone shell is untouched. */
  const wide = useWide();
  const sidebar = useSidebarOpen();
  const nearBottom = useRef(true);
  const follow = useRef(true);
  const settleUntil = useRef(0);
  const loadMs = useRef(0);
  const rowsRef = useRef<Row[]>([]);
  const [status, setStatus] = useState<Status>({ kind: "loading" });
  const [rows, setRowsState] = useState<Row[]>([]);
  const [chat, setChat] = useState<ChatRecord | null>(null);
  const [kept] = useState(() => drafts.read(chatId));
  const [draft, setDraft] = useState(kept.text);
  const [editingId, setEditingId] = useState(kept.editing);
  useEffect(() => drafts.write(chatRef.current, { text: draft, editing: editingId }), [draft, editingId]);
  const [busy, setBusy] = useState(false);
  useUpdateHold(busy);
  const [tokenScale, setTokenScale] = useState(1);
  const [actionRow, setActionRow] = useState<Row | null>(null);
  const [reportRow, setReportRow] = useState<ChatMessage | null>(null);
  const [safety, setSafety] = useState<CrisisResource[] | null>(null);
  const [notice, setNotice] = useState(false);
  /* Read, not taken, on mount: the swap after a heal remounts this screen more than once. */
  const missingModel = useSyncExternalStore(subscribeVault, missingSnapshot);
  const [toast, setToast] = useState<string | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  /** How many attached documents this turn is waiting for before it answers (QA F125/F126); 0 means it is not waiting. */
  const [readingDocs, setReadingDocs] = useState(0);
  /** The pages a summary is reading now (round 132); null when it is not reading. */
  const [readingPages, setReadingPages] = useState<string | null>(null);
  const [preparingPhotos, setPreparingPhotos] = useState(0);
  const [readingId, setReadingId] = useState<string | null>(null);
  /** S43: the text under the quick-action sheet and where it came from ("processText" can hand a result back). */
  const [quick, setQuick] = useState<{ text: string; source: "share" | "processText"; replaceable: boolean } | null>(null);
  /* What dictation last produced; submit() compares it with the sent text so a dictated message counts as the "voice" use (§7.8). */
  const dictatedDraft = useRef<string | null>(null);
  const onDictated = useCallback((text: string) => {
    dictatedDraft.current = text;
  }, []);
  const [lastDictated, setLastDictated] = useState(false);
  const dictation = useDictation({ draft, setDraft, locale: i18n.language, onFinal: onDictated });
  /* Attachments key by chat id; a chat that does not exist yet attaches under a RAM-only key (§5.7). */
  const [draftKey] = useState(() => chatId ?? drafts.newChatKey());
  const [docKey, setDocKey] = useState(draftKey);
  const docs = useDocumentContext(docKey);
  const { library } = useDocuments();
  const nCtx = session.current?.nCtx ?? 4096;
  const setRows = useCallback((update: Row[] | ((r: Row[]) => Row[])) => {
    rowsRef.current = typeof update === "function" ? update(rowsRef.current) : update;
    setRowsState(rowsRef.current);
  }, []);

  /* F385/F386: dictation is an app feature; in a browser the refusal carries the way to the app. */
  const getTheApp = () => void Linking.openURL(GET_APP_URL);
  const flash = (message: string) => {
    setToast(message);
    setTimeout(() => setToast(null), 1400);
  };

  useEffect(() => {
    void library.ready();
  }, [library]);
  /* Opened to ask: the keyboard comes up once the page has arrived, and only the first time. */
  useEffect(() => {
    if (!focusOnOpen?.current) return;
    const timer = setTimeout(() => {
      focusOnOpen.current = false;
      inputRef.current?.focus();
    }, 350);
    return () => clearTimeout(timer);
  }, [focusOnOpen]);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
      };
    }, []),
  );

  useEffect(() => {
    let alive = true;
    const started = Date.now();
    loadSession()
      .then((s) => {
        if (!alive) return;
        loadMs.current = Date.now() - started;
        const line = describeLoad(engine.id, model.id, model.uri, loadMs.current);
        if (line) console.log(line);
        session.current = s;
        setStatus({ kind: "ready" });
      })
      .catch((e: unknown) => {
        const error = errorText(e);
        if (DEV_RESULTS) writeDevResult({ engine: engine.id, model: model.id, error });
        const vault = getVault();
        const missing = vault.forgetMissing(model.id) || vault.missingModel() === model.id;
        if (alive) setStatus({ kind: "error", error, missing });
        /* The file is gone, not broken: back to a model that is here; the remounted chat says what happened. */
        const back = missing ? vault.activeModel()?.model.id : undefined;
        if (alive && back && back !== model.id) onSwitchModel?.(back);
      });
    return () => {
      alive = false;
      abort.current?.abort();
    };
  }, []);

  // Loads once per mount; App remounts this screen (key) when another chat is opened.
  useEffect(() => {
    let alive = true;
    const id = chatRef.current;
    (async () => {
      const dismissed = await store.library.getSetting(NOTICE_KEY);
      if (!alive) return;
      setNotice(dismissed !== "1");
      if (!id) return;
      const [record, messages] = await Promise.all([store.getChat(id), store.listMessages(id)]);
      if (!alive) return;
      if (record) setChat(record);
      setRows(messages);
    })().catch((e: unknown) => console.warn("load chat", e));
    return () => {
      alive = false;
    };
  }, [store, setRows]);

  // Background mid-generation (§10.3 #21): finish within the grace window, else stop and keep the partial with "Continue".
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background" && abort.current) {
        timer = setTimeout(() => {
          stopReason.current = "system";
          abort.current?.abort();
        }, BACKGROUND_GRACE_MS);
      } else if (state === "active" && timer) {
        clearTimeout(timer);
        timer = null;
      }
    });
    return () => {
      sub.remove();
      if (timer) clearTimeout(timer);
    };
  }, []);

  // Desktop menu accelerators (§8.9, §14.4); the chats drawer answers them itself while it is up, so only the front screen acts.
  useShortcut("stop", () => {
    if (!focused.current) return;
    stopReason.current = "user";
    abort.current?.abort();
  });
  useShortcut("search", () => focused.current && onOpenChats());
  useShortcut("continue", () => {
    if (!focused.current || busy) return;
    const last = [...rowsRef.current].reverse().find((r) => r.role === "assistant");
    if (last?.stopped && !last.streaming && !last.loop && last.stoppedBy !== "loop") void continueRow(last);
  });
  useShortcut("new-chat", () => focused.current && onNewChat?.());
  useShortcut("focus-composer", () => focused.current && inputRef.current?.focus());

  const ensureChat = async (firstText: string): Promise<string> => {
    let id = chatRef.current;
    if (id) return id;
    const created = await store.createChat({ modelId: model.id, title: titleFromFirstMessage(firstText) });
    id = created.id;
    chatRef.current = id;
    setChat(created);
    library.moveAttachments(draftKey, id);
    drafts.created(id);
    setDocKey(id);
    onChatCreated(id);
    return id;
  };

  /** Round 132: the attached files whole, or section by section with "Reading page 3 of 9…" on screen; null once Stop is pressed. */
  const readWholeFile = async (s: Session, system: string, question: string, signal: AbortSignal) => {
    try {
      return await library.readWhole(question, {
        docIds: docs.context.docIds,
        nCtx,
        systemPrompt: system,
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

  /**
   * One generation: streams into `targetId` (a fresh pending row, or an existing partial when continuing).
   * `history` is the wire conversation to send; `prefix` is content already on the target row.
   */
  const generate = async (chatIdNow: string, history: Message[], targetId: string, prefix: string, existingMessageId?: string, continueFrom?: ContinueFrom) => {
    const held = session.current;
    if (!held) return;
    dismissAfterSend(Platform.OS, Keyboard);
    setBusy(true);
    const ac = new AbortController();
    abort.current = ac;
    stopReason.current = null;
    /* The guard may have swapped the weights since this render (§6.5): the turn waits for the session that will answer it and is built for that model. */
    const s = await loadSession().catch(() => held);
    session.current = s;
    const model = s.model;
    const nCtx = s.nCtx;
    const modelTier = findModel(BUNDLED_MANIFEST, model.id)?.tier;
    let reply = "";
    /* F390: Continue joins the rest to the words on screen with the separator the script uses, decided once on the first text;
       a resumed turn (F443) needs none, the engine wrote the rest of the same text. */
    let joint: string | null = prefix && !continueFrom ? null : "";
    let sources: Citation[] | null = null;
    let live = true;
    /* Round 134M: a fresh answer never says its own rules back; over files or reworking an answer, only the document rules count. */
    let ruleNet: { instructions: string; question: string; files: boolean } | null = null;
    /* F-134N-1: the question decides whether the turn is about help, and a number the user gave is theirs. */
    let askedNow = "";
    /* Round 134M: the passages are the file's opening, so the source share does not judge the answer (`groundedCitations`). */
    let overview = false;
    const echoNetted = (): string => {
      if (joint === null && reply) joint = continuationSeparator(prefix, reply);
      const text = prefix + (joint ?? "") + reply;
      /* F457: a fresh answer over documents drops the passage header a small model copies onto its first line. */
      const bare = sources && !prefix ? sumsAsWritten(withoutEchoedLabels(text, { streaming: live, citations: sources }), ragUsed.map((h) => h.chunk.text)) : text;
      return ruleNet && !prefix ? withoutEchoedRules(bare, { ...ruleNet, streaming: live }) : bare;
    };
    const shown = (): string => withoutCrisisNumbers(echoNetted(), { streaming: live, question: askedNow, region: deviceRegion() });
    let reasoning = continueFrom?.reasoning ?? "";
    let usage: Usage | undefined;
    let tokens = 0;
    let firstAt = 0;
    let reasoningStart = 0;
    let reasoningMs: number | undefined;
    let citations: Citation[] | undefined;
    let ragUsed: RetrievalHit[] = [];
    /* Set while streaming so the abort below is read as a replacement, not as the user's Stop (which would offer "Continue"). */
    let familySafeHit = false;
    const started = Date.now();
    /* The row changes identity the moment the partial answer is written through, and `patch` must follow it there. */
    let rowId = targetId;
    let savedId = existingMessageId ?? null;
    const partial = new PartialAnswerSaver();
    const patch = (fn: (r: Row) => Row) => setRows((all) => all.map((x) => (x.id === rowId ? fn(x) : x)));
    const sentBefore = existingMessageId ? (rowsRef.current.find((x) => x.id === existingMessageId)?.usage?.sentBytes ?? null) : undefined;
    let sent: number | null = null;
    const counted = countSent(watchSent(), (now) => {
      sent = sentBefore === undefined ? now : sentInAll(sentBefore, now);
      patch((x) => ({ ...x, sent }));
    });
    /* The pending row was labelled at render time; a guard switch since then means another model answers it. */
    if (!existingMessageId) patch((x) => (x.modelId === model.id ? x : { ...x, modelId: model.id }));
    const answerWithoutModel = async (key: string, values?: Record<string, unknown>, safety?: SafetyMark) => {
      counted();
      const saved = await store.appendMessage({ chatId: chatIdNow, role: "assistant", content: t(key, values ?? {}), modelId: model.id, ...(safety ? { safety } : {}) });
      setRows((all) => all.map((x) => (x.id === rowId ? { ...saved, sent } : x)));
    };
    /* §8.8 row 5a: the answer on screen is also on disk, marked as a system stop, so a jetsam kill leaves it there to Continue. */
    const writeThrough = async (): Promise<void> => {
      const content = shown();
      try {
        if (savedId) await store.updateMessage(chatIdNow, savedId, { content, stopped: true, stoppedBy: "system", ...(reasoning ? { reasoning } : {}) });
        else {
          const saved = await store.appendMessage({ chatId: chatIdNow, role: "assistant", content, modelId: model.id, stopped: true, stoppedBy: "system", ...(reasoning ? { reasoning } : {}) });
          savedId = saved.id;
          setRows((all) => all.map((x) => (x.id === rowId ? { ...x, id: saved.id } : x)));
          rowId = saved.id;
        }
        partial.saved(Date.now(), reply.length);
      } catch (e: unknown) {
        /* A disk that will not take the partial is the final write's news (QA R4-F13); the answer keeps streaming. */
        partial.stop();
        if (__DEV__) console.warn("[chat] partial answer not saved", e);
      }
    };
    try {
      const lastUserAt = history.map((m) => m.role).lastIndexOf("user");
      const lastUser = lastUserAt >= 0 ? history[lastUserAt]!.content : "";
      /* F389: what the user asked for, so repetition they requested is not cut as a loop; Continue's own instruction is not the ask. */
      const asked = [...history].reverse().find((m) => m.role === "user" && m.content !== CONTINUE_PROMPT)?.content ?? "";
      askedNow = asked;
      /* The first message moves the attachments off the draft key, so the gate reads the key this chat has now, not the one this render captured. */
      const attachKey = chatIdNow;
      /* Round 133B: "thank you" or "And now" after an answer about a file is chat, not a question for the file. */
      const plainChat = existingMessageId ? null : plainChatKind(lastUser);
      const smallTalk = plainChat !== null;
      /* "Continue" resumes a partial answer with the passages it already saw, so the gate only decides fresh turns. */
      const planTurn = () => planDocsTurn({ ...library.attachmentState(attachKey), smallTalk });
      let turn: ReturnType<typeof planDocsTurn> = !existingMessageId && lastUser ? planTurn() : { kind: "model" };
      /* A file the user attached is read before it is answered about, never after (QA F125/F126). */
      if (turn.kind === "wait") {
        setReadingDocs(library.attachmentState(attachKey).reading);
        try {
          await library.whenAttachmentsRead(attachKey, ac.signal);
        } finally {
          setReadingDocs(0);
        }
        if (ac.signal.aborted) return;
        turn = planTurn();
      }
      /* Round 134N: a question about the assistant itself is answered by the app; asked it, a small model reads its rules out or names its base model. */
      const cardTurn = !existingMessageId && !continueFrom && !docs.documents.length;
      const self = cardTurn ? selfQuestionMatch(lastUser, i18n.language) : null;
      /* Round 134O: today's weather, last night's score, a price right now: offline, the honest answer is the app's; Instant made one up 6 times in 9. */
      const liveData = cardTurn && !self ? liveDataQuestionMatch(lastUser, i18n.language) : null;
      if (self || liveData) {
        const content = self
          ? selfAnswer(self.kind, self.lang, { device: deviceNoun(), model: findModel(BUNDLED_MANIFEST, model.id)?.name })
          : offlineAnswer(liveData!.kind, liveData!.lang, { device: deviceNoun() });
        console.log(self ? `[chat] identity kind=${self.kind} lang=${self.lang} model=${model.id}` : `[chat] offline kind=${liveData!.kind} lang=${liveData!.lang} model=${model.id}`);
        counted();
        const saved = await store.appendMessage({ chatId: chatIdNow, role: "assistant", content, modelId: model.id });
        setRows((all) => all.map((x) => (x.id === rowId ? { ...saved, sent } : x)));
        return;
      }
      /* An attached file with nothing to search says so instead of answering from the model's weights (QA F34). */
      if (turn.kind === "refuse") {
        await answerWithoutModel(turn.messageKey);
        return;
      }
      /* F50: an explicitly prohibited request is refused before a token is generated, so the mode costs nothing when it fires. */
      if (!existingMessageId && screenText(lastUser, familySafe).flagged) {
        await answerWithoutModel("chat.familySafe.refused", undefined, "family-safe");
        return;
      }
      /* Round 132: "summarize this file" reads the whole file; the opening passages alone could only say what the file is. */
      const summary = turn.kind === "retrieve" && !existingMessageId && fileAsk(lastUser) === "summary";
      /* F38: how long this answer should be, as one line in the prompt and a cap for this turn. "Continue" asks for the rest, so it gets the ceiling. */
      const length = planAnswerLength({
        text: lastUser,
        use: summary ? "summarize" : detectUse({ text: lastUser, hasDocuments: docs.documents.length > 0, dictated: lastDictated }),
        continuing: !!existingMessageId,
        plainChat,
      });
      /* F443: a resumed turn keeps the stopped turn's system prompt, so the model goes on under the same instructions and the engine's cache still matches. */
      const lengthLine = continueFrom ? planAnswerLength({ text: lastUser, use: detectUse({ text: lastUser, hasDocuments: docs.documents.length > 0, dictated: lastDictated }), continuing: false }).instruction : length.instruction;
      const questions = history.flatMap((m) => (m.role === "user" && m.content !== CONTINUE_PROMPT ? m.content : [])).reverse();
      const hint = languageHint(lastUser, { language: answerLanguage(questions, i18next.language), besidePaper: turn.kind === "retrieve" });
      const system = turnSystemPrompt({ familySafe, tier: modelTier, languageHint: hint, length: lengthLine, plainChat });
      /* Round 134G: "shorter" after "Thanks" reworks the summary, not the "You're welcome" that came after it. */
      const turns = plainChat === "follow-up" ? followUpWindow(history) : history;
      /* Round 134I: the reworked answer's sources, kept on its row; `history` is the wire copy without them. */
      const reworked = plainChat === "follow-up" ? reworkedAnswer(history) : null;
      const reworkedRow = reworked ? [...rowsRef.current].reverse().find((r) => r.role === "assistant" && r.content === reworked.content) : undefined;
      if (plainChat) console.log(`[chat] plain=${plainChat} window=${turns.length}/${history.length} maxTokens=${length.maxTokens}`);
      const prompt = buildPrompt({ system, summary: chat?.summary, summaryUpTo: chat?.summaryUpTo, messages: turns.map((m, i) => ({ id: String(i), ...m })), nCtx, scale: tokenScale, reserve: replyReserve(length.maxTokens) });
      let messages = prompt.messages;
      let scope: WholeFilePlan | null = null;
      /* Attached documents (§7.3, §8.5): retrieve, fence, cite. */
      if (turn.kind === "retrieve") {
        try {
          const whole = summary ? await readWholeFile(s, system, lastUser, ac.signal) : null;
          if (ac.signal.aborted) {
            setRows((all) => all.filter((x) => x.id !== rowId));
            return;
          }
          scope = whole?.plan ?? null;
          const rag = whole ? { prompt: whole.prompt, retrieveMs: 0, overview: false } : await docs.buildPrompt(lastUser, history.slice(0, lastUserAt), nCtx, system);
          if (rag.prompt.noAnswer) {
            await answerWithoutModel("documents.notFound");
            return;
          }
          messages = rag.prompt.messages;
          citations = rag.prompt.citations;
          sources = rag.prompt.citations;
          ragUsed = rag.prompt.used;
          overview = !!rag.overview;
        } catch (e: unknown) {
          if (ac.signal.aborted) {
            setRows((all) => all.filter((x) => x.id !== rowId));
            return;
          }
          /* A search that failed must not leave the model answering as if nothing were attached, nor claim the file has no text (QA F353). */
          console.warn("[documents] search failed", errorText(e));
          await answerWithoutModel("documents.searchFailed");
          return;
        }
      }
      const opts: GenOpts = { reasoning: false, maxTokens: length.maxTokens };
      if (!existingMessageId && !continueFrom) ruleNet = { instructions: systemOf(messages), question: lastUser, files: !!sources || plainChat === "follow-up" };
      /* F369/F415: one guard for every engine. A second copy never reaches the screen: the guard stops that generation
         (only it, so the user's Stop still means the turn), keeps one copy, and continues once, silently, with harder sampling. */
      let looped = false;
      let attempt = new AbortController();
      const follow = () => attempt.abort();
      ac.signal.addEventListener("abort", follow);
      const run = (wireMessages: Message[], o: GenOpts) => {
        attempt = new AbortController();
        if (ac.signal.aborted) attempt.abort();
        if (DEV_EMPTY_ANSWER) return silenced(engine.generate(s, wireMessages, o, attempt.signal));
        return engine.generate(s, wireMessages, o, attempt.signal);
      };
      const stopLoop = () => attempt.abort();
      /* The retry is the Continue of what is on screen; a Continue turn replaces its own Continue pair. */
      const base = existingMessageId && messages.at(-1)?.content === CONTINUE_PROMPT ? messages.slice(0, -2) : messages;
      const retry = () => run([...base, { role: "assistant", content: shown() }, { role: "user", content: CONTINUE_PROMPT }], { ...opts, ...LOOP_RETRY });
      const onRetry = (kept: string, hit: LoopHit) => console.log(describeLoopRetry(kept, hit));
      /* F443: the resumed turn opens with the text on screen; the retry above stays the round-111 user turn. */
      const firstOpts = continueFrom ? { ...opts, continueFrom } : opts;
      const source =
        citations && !continueFrom ? inWords(run(messages, firstOpts), () => run(askedInWords(messages), firstOpts), () => ac.signal.aborted || wasStoppedByGuard()) : run(messages, firstOpts);
      for await (const d of guardLoops(source, stopLoop, { request: asked, retry, onRetry, prefix, instruction: CONTINUE_PROMPT })) {
        /* F431: the guard dropped a comma the seam left dangling ("capitals," + ". These"). */
        if (d.prefix !== undefined) prefix = d.prefix;
        if (d.trim !== undefined) {
          reply = d.trim;
          const snapshot = shown();
          patch((x) => ({ ...x, content: snapshot }));
        }
        if (d.loop) {
          looped = true;
          reply = d.loop.text;
          const snapshot = shown();
          patch((x) => ({ ...x, content: snapshot }));
          /* Not behind __DEV__: the QA harness and a release logcat both need to see that an answer was cut. */
          console.log(describeLoopCut(d.loop));
        }
        if (d.reasoning) {
          if (!reasoningStart) reasoningStart = Date.now();
          reasoning += d.reasoning;
          const snapshot = reasoning;
          patch((x) => ({ ...x, reasoning: snapshot }));
        }
        if (d.text) {
          if (!firstAt) {
            firstAt = Date.now();
            if (reasoningStart) reasoningMs = firstAt - reasoningStart;
          }
          reply += d.text;
          tokens++;
          const snapshot = shown();
          patch((x) => ({ ...x, content: snapshot }));
          if (partial.due(Date.now(), reply.length)) await writeThrough();
          /* F50: catching it mid-stream is what keeps the text off the screen; the check below still catches what the last chunk added. */
          if (tokens % 8 === 0 && screenText(reply, familySafe).flagged) {
            familySafeHit = true;
            ac.abort();
          }
        }
        if (d.done) usage = d.done;
      }
      live = false;
      counted();
      if (usage && sent !== null) usage = { ...usage, sentBytes: sent };
      /* Not behind __DEV__: QA counts what the user never saw. Lengths only, no text. */
      if (ruleNet && shown() !== reply) console.log(`[chat] rule-echo kept ${shown().length}/${reply.length} chars`);
      /* F-134N-1: a crisis number the model made up is never shown; the app's verified card takes its place. */
      const madeUpNumbers = crisisNumbersIn(reply, asked, deviceRegion()).length;
      if (madeUpNumbers) {
        console.log(`[chat] crisis-number removed n=${madeUpNumbers}`);
        setSafety(helpResources(deviceRegion()));
        if (!shown().trim()) {
          ruleNet = null;
          reply = t("safety.title");
          patch((x) => ({ ...x, content: shown() }));
        }
      }
      const reason = stopReason.current;
      /* F50: the answer the model actually produced is never stored or exported; the row keeps one sentence and the mark. */
      const familySafeReplaced = familySafeHit || screenText(reply, familySafe).flagged;
      if (familySafeReplaced) {
        reply = t("chat.familySafe.replaced");
        reasoning = "";
        reasoningMs = undefined;
        citations = undefined;
        patch((x) => ({ ...x, content: shown(), reasoning: "" }));
      }
      /* The guard aborts through its own controller (background grace on Android, heat, memory): still a system stop with "Continue". */
      const guardStopped = wasStoppedByGuard();
      const loopCut = !familySafeReplaced && looped;
      let stopped = !familySafeReplaced && (ac.signal.aborted || guardStopped || loopCut);
      let stoppedBy: StoppedBy | undefined = !stopped ? undefined : loopCut ? "loop" : reason === "system" || guardStopped ? "system" : "user";
      const nothing = emptyTurn({ reply: shown(), reasoning, stoppedBy });
      if (nothing === "systemStop") {
        /* Not behind __DEV__: QA and a release log need to see a turn that came back empty. */
        console.log(`[chat] empty answer: ${usage?.promptTokens ?? "?"} prompt tokens, ${usage?.completionTokens ?? 0} generated, ${stoppedBy ?? "not stopped"}`);
        stopped = true;
        stoppedBy = "system";
      }
      const safety: SafetyMark | undefined = familySafeReplaced ? "family-safe" : undefined;
      if (scope && !stopped && !familySafeReplaced && reply.trim()) {
        reply = `${reply.trimEnd()}\n\n*${summaryScope(t, scope)}*`;
        patch((x) => ({ ...x, content: shown() }));
      }
      /* A resumed turn's prompt tokens include the prefill, which the estimate does not count. */
      if (usage && !citations && !continueFrom) setTokenScale((prev) => calibrate(prompt.used, usage!.promptTokens, prev));
      if (citations && isNotFoundReply(reply)) {
        reply = t("documents.notFound");
        citations = undefined;
        patch((x) => ({ ...x, content: shown() }));
      } else if (citations) {
        /* A SOURCES strip under words no passage carried is a fabricated citation (QA F366). */
        const kept = groundedCitations(shown(), lastUser, ragUsed, citations, { overview });
        citations = kept.length ? kept : undefined;
      }
      if (reworkedRow?.citations?.length && !familySafeReplaced) {
        const kept = inheritedCitations(shown(), reworkedRow);
        citations = kept.length ? kept : undefined;
      }
      if (!existingMessageId && !familySafeReplaced && docs.documents.length > 0) {
        const bare = withoutStrayMarkers(reply, citations ?? []);
        if (bare !== reply) {
          reply = bare;
          patch((x) => ({ ...x, content: shown() }));
        }
      }
      /* Files attached, no passage behind the answer, and it still says what a file states: it is replaced, not shown. */
      if (!ragUsed.length && !citations?.length && !existingMessageId && !familySafeReplaced && docs.documents.length > 0 && claimsFileContent(reply)) {
        reply = t("documents.opener.nothingRelevant");
        patch((x) => ({ ...x, content: shown() }));
      }
      let keptId: string | null = null;
      if (nothing === "drop" && !savedId) {
        setRows((all) => all.filter((x) => x.id !== rowId));
      } else if (savedId) {
        keptId = savedId;
        /* stopped/stoppedBy are written unconditionally: the write-through marked the row a system stop, and this turn may have ended well. */
        await store.updateMessage(chatIdNow, savedId, {
          content: shown(),
          stopped: !!stopped,
          stoppedBy: stoppedBy ?? null,
          ...(reasoning ? { reasoning } : {}),
          ...(reasoningMs !== undefined ? { reasoningMs } : {}),
          ...(usage ? { usage } : {}),
          ...(citations?.length ? { citations } : {}),
          ...(safety ? { safety } : {}),
        });
        patch((x) => ({ ...x, content: shown(), streaming: false, stopped: !!stopped, stoppedBy, loop: loopCut, ...(usage ? { usage } : {}), ...(citations?.length ? { citations } : {}), ...(safety ? { safety } : {}) }));
      } else {
        const saved = await store.appendMessage({
          chatId: chatIdNow,
          role: "assistant",
          content: shown(),
          modelId: model.id,
          ...(reasoning ? { reasoning } : {}),
          ...(reasoningMs !== undefined ? { reasoningMs } : {}),
          stopped,
          ...(stoppedBy ? { stoppedBy } : {}),
          ...(usage ? { usage } : {}),
          ...(safety ? { safety } : {}),
          ...(citations?.length ? { citations } : {}),
        });
        setRows((all) => all.map((x) => (x.id === rowId ? { ...saved, loop: loopCut, sent } : x)));
        rowId = saved.id;
        keptId = saved.id;
      }
      if (usage) noteAnswerCost({ nCtx: s.nCtx, usage });
      /* The "paused in the background" line belongs to the turn the grace cut, not to the app: without an owner it followed the user into every later chat (QA F28). */
      noteGenerationEnded({ chatId: chatIdNow, guardStopped, keptId });
    } catch (e: unknown) {
      /* A full disk is the strip's news, never an assistant row: the unsaved answer leaves with its pending row (QA R4-F13). */
      if (isNoSpaceError(e)) {
        reportStorageFull();
        noSpace.current = true;
        if (savedId) patch((x) => ({ ...x, streaming: false }));
        else setRows((all) => all.filter((x) => x.id !== rowId));
      } else {
        const error = errorText(e);
        patch((x) => ({ ...x, streaming: false, error }));
      }
    } finally {
      counted();
      abort.current = null;
      setBusy(false);
      /* The sources are measured after `busy` drops, so the follow window stays open a little longer (QA N1: the end sat under the composer). */
      settleUntil.current = Date.now() + SETTLE_MS;
      /* Not the animated scrollToEnd: its stale last-cell target overrode the pins and left the end a line under the composer with the keyboard up (QA N1). */
      if (follow.current || nearBottom.current) requestAnimationFrame(pinToEnd);
      const last = engine.stats();
      const result = { engine: engine.id, model: model.id, uri: model.uri, loadMs: loadMs.current, ...last, elapsedMs: Date.now() - started, info: "devInfo" in engine ? engine.devInfo : undefined };
      if (__DEV__) console.log("[stats]", JSON.stringify(result));
      if (DEV_RESULTS) writeDevResult({ ...result, reply });
    }
  };

  const submit = async (input: string) => {
    const text = input.trim();
    if (!text || !session.current || busy || preparingPhotos > 0) return;
    if (!chatRef.current && chatBlockedByStorage()) return;
    setDraft("");
    const dictated = isDictatedSend(dictatedDraft.current, text);
    setLastDictated(dictated);
    dictatedDraft.current = null;
    if (DEV_RESULTS) writeDevResult({ send: { dictated, use: detectUse({ text, hasDocuments: docs.documents.length > 0, dictated }) } });
    noSpace.current = false;
    let userId: string | null = null;
    const editing = editingId;
    setEditingId(null);
    if (detectCrisis(text)) setSafety(helpResources(deviceRegion()));
    try {
      const chatIdNow = await ensureChat(text);
      if (editing) {
        await store.deleteMessagesFrom(chatIdNow, editing);
        const at = rowsRef.current.findIndex((r) => r.id === editing);
        if (at >= 0) setRows((all) => all.slice(0, at));
        if (chat?.summaryUpTo && !rowsRef.current.some((r) => r.id === chat.summaryUpTo)) setChat((c) => (c ? { ...c, summary: undefined, summaryUpTo: undefined } : c));
      }
      const user = await store.appendMessage({ chatId: chatIdNow, role: "user", content: text });
      userId = user.id;
      const pendingId = `pending-${Date.now()}`;
      setRows((all) => [...all, user, { id: pendingId, chatId: chatIdNow, role: "assistant", content: "", modelId: model.id, createdAt: Date.now(), streaming: true }]);
      nearBottom.current = true;
      follow.current = true;
      requestAnimationFrame(() => scrollListToEnd(list.current, Platform.OS, true));
      const history: Message[] = wire(rowsRef.current).map(toMessage);
      await generate(chatIdNow, history, pendingId, "");
      if (noSpace.current) throw new Error("no-space");
    } catch (e: unknown) {
      if (noSpace.current || isNoSpaceError(e)) {
        /* The turn comes back to the composer whole; a user row the store took without its answer goes (best effort on a disk this full). */
        reportStorageFull();
        if (userId) {
          const id = userId;
          setRows((all) => all.filter((x) => x.id !== id));
          if (chatRef.current) void store.deleteMessagesFrom(chatRef.current, id).catch(() => undefined);
        }
        setDraft(input);
        setBusy(false);
        return;
      }
      flash(errorText(e));
      /* A message the store could not take stays in the composer instead of vanishing with the toast (QA F15). */
      if (!rowsRef.current.some((r) => r.role === "user" && r.content === text)) setDraft(input);
      setBusy(false);
    }
  };
  /* A Send tapped while the model loads (or a photo is still being scaled) is held here and goes the moment nothing holds it. */
  const [queued, setQueued] = useState(false);
  const send = () => {
    const plan = planSend({ text: draft, busy, modelReady: status.kind === "ready" && !!session.current, preparing: preparingPhotos });
    if (plan === "queue") setQueued(true);
    else if (plan === "now") void submit(draft);
  };
  /* The dev voice hook runs once, when the model is ready; these keep it on the live send path instead of that render's. */
  const submitRef = useRef(submit);
  submitRef.current = submit;
  useEffect(() => {
    const next = flushQueued({ queued, text: draft, busy, modelReady: status.kind === "ready" && !!session.current, preparing: preparingPhotos });
    if (next === "wait") return;
    setQueued(false);
    if (next === "send") void submitRef.current(draft);
  }, [queued, draft, busy, status.kind, preparingPhotos]);
  /* The file driver's interval is created once per busy/status change; without this it would send through the render's stale `docs` and miss an attachment made after it. */
  const docsRef = useRef(docs);
  docsRef.current = docs;
  const dictationRef = useRef(dictation);
  dictationRef.current = dictation;

  const regenerate = async (row: Row) => {
    const id = chatRef.current;
    if (!id || busy) return;
    const at = rowsRef.current.findIndex((r) => r.id === row.id);
    if (at < 0) return;
    if (!row.id.startsWith("pending-")) await store.deleteMessagesFrom(id, row.id);
    const before = rowsRef.current.slice(0, at);
    const pendingId = `pending-${Date.now()}`;
    setRows([...before, { id: pendingId, chatId: id, role: "assistant", content: "", modelId: model.id, createdAt: Date.now(), streaming: true }]);
    await generate(id, wire(before).map(toMessage), pendingId, "");
  };

  const continueRow = async (row: Row) => {
    const id = chatRef.current;
    if (!id || busy) return;
    /* Nothing to go on from: Continue on an empty answer asks again. */
    if (!row.content && !row.reasoning) return regenerate(row);
    const at = rowsRef.current.findIndex((r) => r.id === row.id);
    const before = wire(rowsRef.current.slice(0, at)).map(toMessage);
    /* F443: an engine that resumes the turn goes on from the words on screen, with no "Continue" user turn; any other gets the round-111 request. */
    const resumes = engine.capabilities().continuation === true;
    const text = resumes ? prefillText(row.content) : row.content;
    const { history, continueFrom } = continueRequest(before, { content: text, ...(row.reasoning ? { reasoning: row.reasoning } : {}) }, resumes);
    setRows((all) => all.map((x) => (x.id === row.id ? { ...x, streaming: true, stopped: false, loop: false } : x)));
    await generate(id, history, row.id, text, row.id, continueFrom);
  };

  const dismissNotice = () => {
    setNotice(false);
    void store.library.setSetting(NOTICE_KEY, "1");
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    nearBottom.current = contentSize.height - (contentOffset.y + layoutMeasurement.height) < 100;
    if (nearBottom.current) follow.current = true;
  };

  const saveReport = async (report: ReportInput) => {
    await store.library.saveReport(report);
  };
  const emailReport = async (report: ReportInput) => {
    const saved = await store.library.saveReport(report);
    setReportRow(null);
    afterSheetClose(() => void shareFile({ filename: "inborn-report.txt", mimeType: "text/plain", body: reportText(saved) }, t("report.email")));
  };

  useEffect(() => {
    if (!AUTOPROMPT || status.kind !== "ready") return;
    const timer = setTimeout(() => void submit(AUTOPROMPT), 2000);
    return () => clearTimeout(timer);
  }, [status.kind]);

  useEffect(() => {
    if (!AUTOPROMPT_FILE || status.kind !== "ready" || busy) return;
    const timer = setInterval(() => {
      const file = new File(Paths.document, AUTOPROMPT_FILE);
      if (!file.exists) return;
      const raw = file.textSync().trim();
      file.delete();
      if (raw === "/scroll") return scrollListToEnd(list.current, Platform.OS, false);
      const lines = raw.split("\n");
      /* `file: <name>`: the attach sheet's "Add a file" with the system picker replaced by that file, so the file door can be driven. */
      const picked = lines.find((l) => l.startsWith("file:"));
      if (picked) {
        const name = picked.slice("file:".length).trim();
        const uri = new File(Paths.document, name).uri;
        void pickIntoLibrary(library, async () => ({ uri, name, text: async () => "" })).then((r) => onPickedRef.current(r));
        return;
      }
      /* The document half of the same file driver: `attach: <name in Documents>`. */
      const attach = lines.filter((l) => l.startsWith("attach:")).map((l) => l.slice("attach:".length).trim());
      if (attach.length) {
        void (async () => {
          for (const name of attach) {
            const doc = await library.importFile(new File(Paths.document, name).uri, name);
            docsRef.current.attach(doc.id);
          }
        })();
        return;
      }
      const text = lines.join("\n").trim();
      if (text) void submitRef.current(text);
    }, 1500);
    return () => clearInterval(timer);
  }, [status.kind, busy]);

  /* A shared item (§7.7): files join the library and this chat; text opens the quick-action sheet (S43). Consumed once, when the model is up. */
  const inFront = useIsFocused();
  useEffect(() => {
    if (!seed || status.kind !== "ready" || !inFront) return;
    onSeedConsumed?.();
    if (seed.kind === "files") {
      void (async () => {
        let attached = 0;
        for (const f of seed.files) {
          const name = sharedName(f.uri, f.name, f.mimeType);
          const doc = await library.importFile(f.uri, name);
          if (doc.status === "failed" || doc.status === "empty") flash(t("quick.fileFailed", { name: isolateName(name) }));
          else {
            docs.attach(doc.id);
            attached++;
          }
        }
        if (attached) flash(t("quick.filesAttached", { count: attached }));
        const { text } = seed;
        if (text) setDraft((d) => addToDraft(d, text));
      })();
      return;
    }
    /* Only once this screen is in front (the sheet another screen had open is gone): a second Modal presented meanwhile never shows on iOS. */
    afterSheetClose(() => setQuick({ text: seed.text, source: seed.kind === "processText" ? "processText" : "share", replaceable: seed.kind === "processText" && seed.replaceable }));
  }, [seed, status.kind, inFront]);

  /* The sheet streams through the same guarded engine as a chat turn; `busy` keeps the composer quiet meanwhile. */
  const runQuick = (messages: Message[], signal: AbortSignal, turn: { action: QuickActionId; text: string }): AsyncIterable<Delta> => {
    const s = session.current;
    const length = planAnswerLength({ text: turn.text, use: detectUse({ text: turn.text, quickAction: turn.action }) });
    const gen = engine.generate(s!, messages, { reasoning: false, maxTokens: length.maxTokens, temperature: 0.3 }, signal);
    dismissAfterSend(Platform.OS, Keyboard);
    setBusy(true);
    return {
      [Symbol.asyncIterator]: async function* () {
        try {
          for await (const d of gen) yield d;
        } finally {
          setBusy(false);
        }
      },
    };
  };
  const closeQuick = () => {
    const q = quick;
    setQuick(null);
    if (q?.source === "processText") finishProcessText(null);
  };
  const openQuickInChat = async (userTurn: string, result: string | null) => {
    const q = quick;
    setQuick(null);
    if (q?.source === "processText") finishProcessText(null);
    if (!result) return setDraft((d) => addToDraft(d, userTurn));
    try {
      const chatIdNow = await ensureChat(userTurn);
      const user = await store.appendMessage({ chatId: chatIdNow, role: "user", content: userTurn });
      const answer = await store.appendMessage({ chatId: chatIdNow, role: "assistant", content: result, modelId: model.id });
      setRows((all) => [...all, user, answer]);
      requestAnimationFrame(() => scrollListToEnd(list.current, Platform.OS, true));
    } catch (e: unknown) {
      flash(errorText(e));
    }
  };
  const replaceFromQuick = (result: string) => {
    setQuick(null);
    if (finishProcessText(result)) flash(t("quick.replaced"));
  };

  const lastUserRow = [...rows].reverse().find((r) => r.role === "user");
  const lastAssistant = [...rows].reverse().find((r) => r.role === "assistant");
  /* Photos of an older version stay in the chat, but the model no longer sees them, so that answer cannot be asked for again. */
  const canRetry = !lastUserRow?.images?.length;
  const noModel = model.id === NULL_MODEL_ID;
  const modelLine = useModelLine();
  /* The line above the field says where the model stands; the card is for what one line cannot say. */
  const getModel = noModel && !modelLine && sealState !== "loading" ? <EmptyModel onGet={() => onOpenStorage?.()} /> : null;
  const sealOverride = sealState && sealState !== "sealed" && sealState !== "generating" ? sealState : undefined;
  const sealLabel = sealOverride === "loading" ? t("chat.delivering") : sealOverride === "unsealed" ? t("proof.unsealed") : t("chat.sealed");
  const attachedNames = docs.documents.map((d) => d.name);
  const onPicked = (r: PickOutcome) => {
    if (r.kind === "error") flash(t(`documents.error.${r.error}`, { defaultValue: r.error }));
    else if (r.kind === "imported") docs.attach(r.id);
  };
  const onPickedRef = useRef(onPicked);
  onPickedRef.current = onPicked;
  const importFile = () => {
    setAttachOpen(false);
    afterSheetClose(() => {
      void pickIntoLibrary(library).then(onPicked, (e: unknown) => flash(errorText(e)));
    });
  };
  const onMic = () => {
    if (readingId) void stopSpeaking().then(() => setReadingId(null));
    dictation.toggle();
  };
  const readAloud = (row: Row) => {
    setActionRow(null);
    if (readingId === row.id && isSpeaking()) {
      void stopSpeaking().then(() => setReadingId(null));
      return;
    }
    setReadingId(row.id);
    const started = Date.now();
    afterSheetClose(() =>
      void speak(markdownToText(row.content), { uiLocale: i18n.language, onStart: () => devVoiceRecord("readAloud", { ttsStartMs: Date.now() - started, chars: row.content.length }), onDone: () => setReadingId((r) => (r === row.id ? null : r)), onError: () => setReadingId(null) }).then((outcome) => {
        if (outcome !== "no-voice") return;
        setReadingId(null);
        flash(t("chat.readAloud.none"));
      }),
    );
  };
  const attachPhoto = async (source: "library" | "camera") => {
    setPreparingPhotos((n) => n + 1);
    try {
      const photo = await pickPhoto(source);
      if (!photo.ok) {
        if (photo.reason === "permission") flash(t("chat.image.permission", { device: deviceNoun() }));
        else if (photo.reason === "failed") flash(t("chat.image.failed"));
        return;
      }
      const name = photoName(t("chat.attach.photo"));
      const doc = await library.importFile(photo.uri, name).finally(() => deleteFile(photo.uri));
      if (doc.status === "failed" || doc.status === "empty") flash(t("quick.fileFailed", { name: isolateName(name) }));
      else docsRef.current.attach(doc.id);
    } catch (e: unknown) {
      console.warn("[documents] photo", errorText(e));
      flash(t("chat.image.failed"));
    } finally {
      setPreparingPhotos((n) => n - 1);
    }
  };
  const addPhoto = (source: "library" | "camera") => {
    setAttachOpen(false);
    /* iOS refuses to present the picker while the sheet's modal is still dismissing. */
    afterSheetClose(() => void attachPhoto(source));
  };
  const micPhase = dictation.phase.kind;
  const micLine = micPhase === "listening" ? t("voice.listeningHint") : micPhase === "transcribing" ? t("voice.transcribingHint") : null;

  /* One line above the field at a time: what blocks the user first, what is running next, advice last. */
  const composerLine = (): ComposerLine | null => {
    const name = chipLabel(t, model.id);
    if (toast) return { id: "toast", text: toast };
    if (status.kind === "error") return { id: "status-line", tone: "danger", text: status.missing ? t("chat.modelMissing", { model: name }) : t("chat.loadFailed", { model: name, error: status.error }) };
    if (noModel && modelLine) return modelLine;
    const canBeWrong: ComposerLine | null = notice ? { id: "notice", text: t("chat.canBeWrong", { device: deviceNoun() }), action: { id: "notice-dismiss", label: t("safety.dismiss"), onPress: dismissNotice } } : null;
    if (noModel) return rows.length ? { id: "status-line", text: name } : canBeWrong;
    /* A question can be sent while the model loads, and the notice has to come before the first one (EU AI Act, art. 50). */
    if (canBeWrong && !rows.length && !queued && status.kind === "loading") return canBeWrong;
    if (status.kind === "loading") return { id: "composer-waiting", tone: "accent", busy: true, text: t(queued ? "chat.queued" : "chat.loading", { model: name }) };
    if (preparingPhotos) return { id: "composer-preparing", tone: "accent", busy: true, text: t("chat.image.preparing", { count: preparingPhotos }) };
    if (readingPages) return { id: "reading-pages", text: readingPages };
    if (readingDocs) return { id: "reading-docs", text: t("documents.reading", { count: readingDocs }) };
    if (micLine) return { id: "mic-line", tone: "accent", text: micLine };
    if (editingId !== null) {
      const cancel = () => {
        setEditingId(null);
        setDraft("");
      };
      return { id: "composer-editing", text: t("chat.editing"), action: { id: "cancel-edit", label: t("chats.cancel"), onPress: cancel } };
    }
    if (missingModel) {
      return { id: "model-missing", text: t("chat.modelMissing", { model: chipLabel(t, missingModel) }), action: { id: "model-missing-dismiss", label: t("safety.dismiss"), onPress: () => void getVault().takeMissing() } };
    }
    return canBeWrong;
  };

  /* Headless voice proof (dev bundles only): whisper over WAVs pushed into Documents, TTS latency, numbers → dev-run.json. */
  useEffect(() => {
    if (!DEV_AUTOVOICE.length || status.kind !== "ready") return;
    let alive = true;
    void (async () => {
      const results: Record<string, unknown>[] = [];
      let whisperLoadMs = 0;
      try {
        await getWhisper().load();
        whisperLoadMs = getWhisper().loadMs;
        for (const name of DEV_AUTOVOICE) {
          const uri = new File(Paths.document, name).uri;
          /* Through the composer, not past it: this is the only way the "voice" use can be reached without a speech service. */
          if (DEV_AUTOVOICE_DICTATE) {
            const spoken = await dictationRef.current?.dictateFile(uri);
            results.push({ file: name, text: spoken, dictated: true });
            if (!alive) return;
            if (spoken) await submitRef.current?.(spoken);
          } else {
            const r = await getWhisper().transcribeFile(uri);
            results.push({ file: name, ...r });
          }
          if (!alive) return;
        }
        let ttsStartMs: number | undefined;
        if (DEV_AUTOVOICE_TTS && results[0]) {
          const started = Date.now();
          await speak(String(results[0].text), { uiLocale: i18n.language, onStart: () => (ttsStartMs = Date.now() - started) });
        }
        writeDevResult({ voice: { whisperLoadMs, results, ttsStartMs } });
      } catch (e: unknown) {
        writeDevResult({ voice: { whisperLoadMs, error: errorText(e), results } });
      }
    })();
    return () => {
      alive = false;
    };
  }, [status.kind]);

  const [topH, setTopH] = useState(0);
  const [bottomH, setBottomH] = useState(0);
  const bottomInset = composerInset(bottomH, lift, insets.bottom);
  const listHeight = useRef(0);
  /* Twice, so the second pass sees the frame that just grew (QA N1). */
  const pinToEnd = () => {
    const once = () => scrollListToEnd(list.current, Platform.OS, false);
    once();
    requestAnimationFrame(once);
  };
  const following = () => follow.current || nearBottom.current;
  /* An attached file or a hold card grows the floating composer; the end it now covers comes back into view once the padding lands. */
  useEffect(() => {
    if (!liquidGlass || !bottomH || !following()) return;
    settleUntil.current = Date.now() + SETTLE_MS;
    pinToEnd();
  }, [bottomInset]);
  /* The keyboard lift shrinks the list but keeps its top offset, so the last answer would slide under the composer (QA N1). */
  const onListLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    const shrank = h < listHeight.current;
    listHeight.current = h;
    if (shrank && following()) pinToEnd();
  };
  useEffect(() => {
    if (Platform.OS === "web") return;
    const sub = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => {
      settleUntil.current = Date.now() + SETTLE_MS;
      if (following()) pinToEnd();
    });
    return () => sub.remove();
  }, []);
  const top = (
    <>
      <FloatingToolbar style={styles.header}>
        {/* The sidebar is the chats door on a wide window; with it hidden the header takes the job back. */}
        {wide && sidebar ? (
          <View style={styles.headerBtn} />
        ) : (
          <View style={styles.headerStart}>
            {onHome ? (
              <Pressable testID="chat-home" accessibilityRole="button" accessibilityLabel={t("a11y.back")} onPress={onHome} style={styles.headerBtn}>
                <Icon name="chevronLeft" size={24} color={theme.text2} />
              </Pressable>
            ) : null}
            <Pressable testID="open-chats" accessibilityRole="button" onPress={wide ? () => setSidebarOpen(true) : onOpenChats} hitSlop={onHome ? undefined : 8} style={styles.headerBtn}>
              <Text style={[type.body, { color: theme.text2 }]}>{t("chats.title")}</Text>
            </Pressable>
          </View>
        )}
        <View style={styles.sealWrap}>
          <Seal size={28} color={sealMark.ring} glow={theme.accent} state={sealOverride} progress={sealProgress} generating={busy} label={sealLabel} />
          {compactChrome(fontScale) ? null : (
            <Text testID="seal-label" numberOfLines={1} style={[type.monoLabel, styles.sealLabel, { color: sealOverride === "unsealed" ? theme.danger : theme.sealed }]}>
              {sealLabel}
            </Text>
          )}
        </View>
        <View style={styles.headerBtn} />
      </FloatingToolbar>
      <BannerSpacer />
    </>
  );
  /* On a computer the empty chat is the home, and the field stands in its middle until the first question. */
  const starting = wide && Platform.OS === "web" && !rows.length;
  const started = useRef(starting);
  useEffect(() => {
    if (started.current && !starting) inputRef.current?.focus();
    started.current = starting;
  }, [starting]);
  const bottom = (
    <>
      {attachedNames.length ? (
        <View testID="attached-docs" style={styles.chips}>
          {docs.documents.map((d) => (
            <Pressable key={d.id} testID={`attached-chip-${d.id}`} accessibilityRole="button" accessibilityLabel={t("chat.attach.detach", { name: isolateName(d.name) })} onPress={() => docs.detach(d.id)} style={[shape.chip, styles.docChip, { backgroundColor: theme.surface2, borderColor: theme.accent }]}>
              <Icon name="paperclip" size={12} color={theme.accent} />
              <Text numberOfLines={1} style={[type.caption, styles.docChipText, { color: theme.text }, nameLine(d.name)]}>
                {d.name}
              </Text>
              <Icon name="x" size={12} color={theme.text3} />
            </Pressable>
          ))}
        </View>
      ) : null}
      {/* The question can be written while the model is still on its way; only Send waits for it. */}
      <Composer
        inputRef={inputRef}
        onAttach={() => setAttachOpen(true)}
        attachedCount={attachedNames.length}
        onMic={onMic}
        mic={micPhase}
        value={draft}
        onChange={setDraft}
        onSend={send}
        onStop={() => {
          stopReason.current = "user";
          abort.current?.abort();
        }}
        busy={busy}
        disabled={status.kind === "error" || noModel}
        line={composerLine()}
        placeholder={t("chat.placeholder")}
        roomy={starting}
      />
    </>
  );

  const bottomBlock = starting ? null : wide ? <View style={styles.column}>{bottom}</View> : bottom;

  return (
    <View style={[styles.root, { backgroundColor: theme.bg, paddingTop: liquidGlass ? 0 : insets.top + 8, paddingBottom: lift || insets.bottom }]}>
      {/* Glass only reads as glass with content moving under it (§9.7): on iOS 26 both bars float over the list, which pads itself by their measured heights. */}
      {liquidGlass ? null : top}
      <FlatList
        ref={list}
        {...listClipping}
        data={rows}
        keyExtractor={(r) => r.id}
        /* The list hugs the bottom so a conversation grows upward; an empty chat has nothing to hug, and at desktop height that left 380 px of nothing above the seal (QA F235). */
        contentContainerStyle={[styles.list, starting ? styles.listStart : rows.length ? null : styles.listEmpty, wide ? styles.column : null, liquidGlass ? { paddingTop: topH + 8, paddingBottom: bottomInset } : null]}
        onScroll={onScroll}
        onLayout={onListLayout}
        scrollEventThrottle={64}
        keyboardShouldPersistTaps="handled"
        accessibilityActions={[{ name: "readLatest", label: t("chat.a11y.readLatest") }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === "readLatest" && lastAssistant?.content) AccessibilityInfo.announceForAccessibility(lastAssistant.content);
        }}
        /* iOS only, for the floating-bar inset; pinning index 0 while the list is empty would cancel it (QA B10), and on Android the pin holds the view in place while an answer streams. */
        maintainVisibleContentPosition={rows.length && Platform.OS === "ios" ? { minIndexForVisible: 0 } : undefined}
        /* The user's own drag decides whether the answer is followed (§9.6, 100 px): the animated send scroll lands short while the new cells are unmeasured, so `nearBottom` alone goes stale. */
        onScrollBeginDrag={() => {
          follow.current = false;
        }}
        onContentSizeChange={() => {
          if ((busy || Date.now() < settleUntil.current) && following()) pinToEnd();
        }}
        ListHeaderComponent={safety ? <SafetyCard resources={safety} onDismiss={() => setSafety(null)} /> : null}
        ListEmptyComponent={starting ? (
          <ChatStart composer={<View>{bottom}</View>} model={getModel} onOpenFile={importFile} onAddPhoto={readsPhotos() ? () => void attachPhoto("library") : undefined} onShown={() => inputRef.current?.focus()} />
        ) : (
          <View style={styles.empty}>
            <Seal size={72} color={sealMark.ring} glow={theme.accent} state={sealOverride} progress={sealProgress} generating={false} haptics={false} label={sealLabel} />
            <Text testID="empty-headline" style={[type.title, styles.headline, { color: theme.text }]}>
              {t("home.headline")}
              <Text style={{ color: theme.sealed }}>{`\n${t("home.stays", { device: deviceNoun() })}`}</Text>
            </Text>
            {Platform.OS === "web" ? null : (
              <Text testID="empty-scope" style={[type.bodySmall, styles.headline, { color: theme.text2 }]}>
                {t("chat.empty.scope")}
              </Text>
            )}
            {getModel}
          </View>
        )}
        /* A chat kept from an older version whose model is gone. */
        ListFooterComponent={rows.length ? getModel : null}
        renderItem={({ item }) =>
          item.role === "user" ? (
            <UserMessage message={item} onLongPress={() => setActionRow(item)} />
          ) : (
            <AssistantMessage row={item} newest={item.id === lastAssistant?.id} downloading={reading.fetching} onProof={openProof} onLongPress={() => setActionRow(item)} onContinue={item.id === lastAssistant?.id ? () => void continueRow(item) : undefined} onRegenerate={item.id === lastAssistant?.id && canRetry ? () => void regenerate(item) : undefined} />
          )
        }
      />
      {liquidGlass ? null : bottomBlock}
      {liquidGlass ? (
        <ChromeBar style={[styles.overlayTop, { paddingTop: insets.top + 8 }]} onLayout={(e) => setTopH(e.nativeEvent.layout.height)}>
          {top}
        </ChromeBar>
      ) : null}
      {liquidGlass ? (
        <ChromeBar style={[styles.overlayBottom, { bottom: lift }]} onLayout={(e) => setBottomH(e.nativeEvent.layout.height)}>
          {bottomBlock}
        </ChromeBar>
      ) : null}

      <Sheet visible={actionRow !== null} onClose={() => setActionRow(null)} testID="message-actions" scroll={false}>
        {actionRow ? (
          <>
            <SheetItem
              testID="action-copy"
              label={t("chat.copy")}
              onPress={() => {
                void copyText(actionRow.role === "assistant" ? markdownToText(actionRow.content) : actionRow.content);
                setActionRow(null);
                flash(t("chat.copied"));
              }}
            />
            {actionRow.role === "user" && actionRow.id === lastUserRow?.id ? (
              <SheetItem
                testID="action-edit"
                label={t("chat.edit")}
                hint={t("chat.editHint")}
                disabled={busy}
                onPress={() => {
                  setDraft(actionRow.content);
                  setEditingId(actionRow.id);
                  setActionRow(null);
                }}
              />
            ) : null}
            {actionRow.role === "assistant" && actionRow.id === lastAssistant?.id && canRetry ? (
              <SheetItem
                testID="action-regenerate"
                label={t("chat.regenerate")}
                disabled={busy}
                onPress={() => {
                  const row = actionRow;
                  setActionRow(null);
                  void regenerate(row);
                }}
              />
            ) : null}
            {actionRow.role === "assistant" ? <SheetItem testID="action-read" label={readingId === actionRow.id ? t("chat.readAloud.stop") : t("chat.readAloud")} onPress={() => readAloud(actionRow)} /> : null}
            {actionRow.role === "assistant" ? (
              <SheetItem
                testID="action-report"
                label={t("report.title")}
                onPress={() => {
                  const row = actionRow;
                  setActionRow(null);
                  afterSheetClose(() => setReportRow(row));
                }}
              />
            ) : null}
          </>
        ) : null}
      </Sheet>
      <ReportSheet message={reportRow} onClose={() => setReportRow(null)} onSave={saveReport} onEmail={emailReport} />
      <QuickActionsSheet
        visible={quick !== null}
        onClose={closeQuick}
        text={quick?.text ?? ""}
        replaceable={!!quick?.replaceable}
        run={runQuick}
        busy={busy && quick === null}
        onReplace={replaceFromQuick}
        onOpenInChat={(turn, result) => void openQuickInChat(turn, result)}
        uiLocale={i18n.language}
        onToast={flash}
      />
      <AttachSheet visible={attachOpen} onClose={() => setAttachOpen(false)} onImport={importFile} {...(readsPhotos() ? { onPhoto: addPhoto } : {})} />
      <Sheet visible={dictation.problem !== null} onClose={dictation.clearProblem} testID="mic-problem" scroll={false}>
        {dictation.problem?.kind === "permission" ? (
          <View style={styles.problem}>
            <Text style={[type.body, type.strong, { color: theme.text }]}>{t("voice.permission.title")}</Text>
            <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("voice.permission.body")}</Text>
          </View>
        ) : dictation.problem?.kind === "unsupported" ? (
          <>
            <View style={styles.problem}>
              <Text style={[type.bodySmall, { color: theme.text2 }]}>{Platform.OS === "web" ? t("voice.unsupportedWeb") : t("voice.unsupported")}</Text>
            </View>
            {Platform.OS === "web" ? <SheetItem testID="mic-get-app" label={t("web.getApp")} onPress={getTheApp} /> : null}
          </>
        ) : dictation.problem?.kind === "error" ? (
          <View style={styles.problem}>
            <Text style={[type.bodySmall, { color: theme.danger }]}>{t("voice.error", { message: dictation.problem.message })}</Text>
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, minHeight: 44, gap: 8 },
  sealLabel: { flexShrink: 1 },
  overlayTop: { position: "absolute", top: 0, left: 0, right: 0 },
  overlayBottom: { position: "absolute", bottom: 0, left: 0, right: 0 },
  headerStart: { flexDirection: "row", alignItems: "center" },
  headerBtn: { minWidth: 44, minHeight: 44, justifyContent: "center" },
  sealWrap: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  list: { padding: 16, gap: 14, flexGrow: 1, justifyContent: "flex-end" },
  listEmpty: { justifyContent: "center" },
  listStart: { justifyContent: "flex-start" },
  /* §8.9 text measure: the stream and the composer keep 680 px however wide the window is. */
  column: { width: "100%", maxWidth: COLUMN_WIDTH, alignSelf: "center" },
  empty: { alignItems: "center", gap: 12, marginBottom: 32 },
  headline: { textAlign: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingBottom: 4 },
  docChip: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 30, maxWidth: 220 },
  docChipText: { flexShrink: 1 },
  problem: { paddingHorizontal: 16, paddingVertical: 10, gap: 6 },
});
