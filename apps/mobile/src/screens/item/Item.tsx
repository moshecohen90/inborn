import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { Icon, MIN_TOUCH } from "@inborn/ui";
import { cleanLines, clock, formOf, FORMS, FREE_DOCUMENTS, isDictated, isPaper, isUntold, monthOf, PAGE_MS, pageAt, pageSource, type AskedLine, type FormId, type LearnedWord, type Recording, type TranscriptLine } from "@inborn/core";
import { shape } from "../../components/chat/styles";
import { IconButton } from "../../components/IconButton";
import { BannerSpacer } from "../../components/shell/bannerInset";
import { PremiumTag } from "../../components/shell/PremiumTag";
import { Button } from "../../components/shell/primitives";
import { Header } from "../../components/shell/Screen";
import { readsPhotos } from "../../documents/extract";
import { afterSheetClose } from "../../lib/sheetHandover";
import { useTheme } from "../../lib/theme";
import { useContentMaxWidth } from "../../lib/useLayout";
import { openPaywall, useEntitlement } from "../../licence";
import { foldersOf } from "../../recordings/folders";
import type { RecordingsService, RecordingsState, Written } from "../../recordings/service";
import { listenerFor } from "../../recordings/speechModels";
import { useItem } from "../../recordings/useItem";
import { useListener } from "../../recordings/useListener";
import { usePlayer } from "../../recordings/usePlayer";
import { useWriter } from "../../recordings/useWriter";
import { useAppServices } from "../../services/AppServices";
import { useType } from "../../services/type";
import { useVault } from "../../vault/hooks";
import { AskSheet } from "../ask/AskSheet";
import { freeAgain, pageMeta, placeIn } from "../home/meta";
import { PaperSheet } from "../home/PaperSheet";
import { usePaper } from "../home/usePaper";
import { Card } from "./Card";
import { CompareSheet } from "./CompareSheet";
import { Document } from "./Document";
import { DownloadCard } from "./DownloadCard";
import { FolderSheet } from "./FolderSheet";
import { FormsSheet } from "./FormsSheet";
import { HeaderButton } from "./HeaderButton";
import { ItemMenu } from "./Menu";
import { Notes } from "./Notes";
import { PlayerBar } from "./PlayerBar";
import { ReadFailed } from "./ReadFailed";
import { ShareSheet } from "./ShareSheet";
import { StatusCard } from "./StatusCard";
import { unreadPages } from "./textBlocks";
import { Transcript } from "./Transcript";
import { useOtherVersion } from "./useOtherVersion";
import { ViewChips, type ItemView } from "./ViewChips";
import { lockedMinutes, statusOf } from "./status";
import { WordSheet } from "./WordSheet";

/* The count is said once it is worth planning by. */
const FEW_LEFT = 5;

/** One recording or paper: its sound, what came of it, and every word. `line` is where a search led, `spoken` when it found it in the words as they were said. */
export function ItemScreen({ id, line, spoken }: { id: string; line: number | null; spoken: boolean }) {
  const theme = useTheme();
  const router = useRouter();
  const { service, state, row, written, failed, retry } = useItem(id);
  const live = state?.live?.id === id;
  const gone = !!state && !row;
  /* Only the screen in front leaves: two pages of one item can be open, with a comparison between them. */
  useFocusEffect(
    useCallback(() => {
      if (live) router.replace("/recording");
      /* Deleted here or from the list: one way out for both. */
      else if (gone && router.canGoBack()) router.back();
      else if (gone) router.replace("/");
    }, [live, gone, router]),
  );
  if (!service) return <Redirect href="/" />;
  if (!state || !row || live) return <View style={[styles.flex, { backgroundColor: theme.bg }]} />;
  return <Item service={service} state={state} row={row} written={written} line={line} spoken={spoken} unread={failed && !written} onReadAgain={retry} />;
}

interface ItemProps {
  service: RecordingsService;
  state: RecordingsState;
  row: Recording;
  written: Written | null;
  line: number | null;
  spoken: boolean;
  /** Nothing of it could be read. */
  unread: boolean;
  onReadAgain: () => void;
}

function Item({ service, state, row, written, line, spoken, unread, onReadAgain }: ItemProps) {
  const theme = useTheme();
  const type = useType();
  const insets = useSafeAreaInsets();
  const maxWidth = useContentMaxWidth();
  const { t, i18n } = useTranslation();
  const { tier } = useEntitlement();
  const { id } = row;
  const paper = isPaper(row);
  const dictated = isDictated(row);
  const own = row.origin !== "sample" && !paper;
  /* The text on the screen is about to be replaced: a correction would land in the new one. */
  const again = state.again?.id === id ? state.again : null;
  const fixed = !!again && !again.failed;
  const itemTier = service.tierOf(id);
  const writer = useWriter();
  const listener = useListener(own ? row.language : null);
  const { vault } = useVault();
  const hasListener = !!row.language && !!vault.locate(listenerFor(row.language));
  const player = usePlayer(row.audio ? service.path(row.audio) : null, row.durationMs);
  const { prefs, updatePrefs } = useAppServices();
  /* Until one is chosen the newest document is shown. A search result is a sentence: it is shown in the text, not in a document made of it. */
  const [view, setView] = useState<ItemView | null>(line === null ? null : dictated && !spoken ? "base" : "text");
  const [marked, setMarked] = useState(line);
  /* Notes that arrive meanwhile are a step further; they do not take the text away from whoever reads or corrects it. */
  const stay = useCallback(() => setView("text"), []);
  const [sheet, setSheet] = useState<"ask" | "share" | "menu" | "forms" | "folder" | "compare" | null>(null);
  const [word, setWord] = useState<LearnedWord | null>(null);
  /* The sheet the correction was typed in is still closing. */
  const learn = (corrected: Promise<LearnedWord | null>) => corrected.then((w) => void (w && afterSheetClose(() => setWord(w))));
  const [ids] = useState([id]);
  const folders = useMemo(() => foldersOf(state.recordings), [state.recordings]);
  const cut = useCutShort(service, state, id);
  useEffect(() => () => service.seenAgain(id), [service, id]);
  const closeSheet = () => setSheet(null);
  const more = usePaper({ add: (sheets) => service.addPages(id, sheets), from: row.durationMs / PAGE_MS });
  const other = useOtherVersion(service, row);

  const lines = written?.lines ?? [];
  const from = useRef(line);
  useEffect(() => {
    const at = from.current === null ? null : lines.find((l) => l.no === from.current);
    if (!at) return;
    from.current = null;
    if (row.audio) player.seek(at.startMs);
  }, [lines, player, row.audio]);

  /* The sound of the sentence is right here; a sentence of a paper is shown on its page. */
  const router = useRouter();
  const papers = written?.papers;
  const pages = useMemo(() => {
    if (!paper || !papers) return undefined;
    const shown = (page: number) => !!pageSource(papers, page);
    return { shown, unread: unreadPages(row, lines, shown), open: (page: number, no?: number) => router.push({ pathname: "/item/page", params: { id, page, ...(no ? { line: no } : {}) } }) };
  }, [paper, papers, row, lines, id, router]);
  const show = useCallback(
    (l: TranscriptLine) => {
      if (row.audio) return player.play(l.startMs);
      setMarked(l.no);
      const page = pageAt(l.startMs);
      if (pages?.shown(page)) pages.open(page, l.no);
      else setView("text");
    },
    [player, row.audio, pages],
  );
  const showSource = (l: AskedLine) => {
    closeSheet();
    afterSheetClose(() => show(l));
  };

  const forms = written?.forms ?? [];
  const form = view === "base" || view === "text" ? null : (forms.find((f) => f.form === view) ?? forms.at(-1) ?? null);
  /* A model writing a document out of a conversation loses doses and decisions: only the speaker's own sentences become one. */
  const missing = !dictated || writer.kind === "none" || !lines.length ? [] : FORMS.filter((f) => !forms.some((x) => x.form === f.id));
  const mayMake = service.mayMake(id);
  const chooseForm = () => (mayMake ? setSheet("forms") : openPaywall("documents"));
  const retake = (origin: "dictation" | "mic") => {
    const standing = prefs.dictationForm;
    return service.retake(id, origin, origin === "dictation" && standing !== "clean" ? standing : null);
  };
  const make = (id: FormId) => {
    closeSheet();
    setView(id);
    if (row.origin === "dictation" && prefs.dictationForm === null) updatePrefs({ dictationForm: id });
    void service.askForm(row.id, id);
  };

  const noted = !!written?.notes || !!written?.draft?.parts.length;
  const tabbed = dictated ? !!lines.length : noted;
  const made = tabbed && view !== "text";
  /* Sharing, writing again and deleting are about what is on the screen. */
  const shownForm = made ? form : null;
  const clean = useMemo(() => (dictated ? cleanLines(lines, row.language) : lines), [dictated, lines, row.language]);
  const status = statusOf(row, written, state, itemTier, writer);
  const locked = lockedMinutes(row, itemTier);
  const walled = service.isWalled(id) && !!lines.length && !status && writer.kind !== "none";
  const left = service.documentsLeft();
  const fewLeft = shownForm && shownForm.coveredMs > 0 && left !== null && left <= FEW_LEFT && state.documents[id] === monthOf(Date.now());
  const gift = state.gift === id && tier === "free" && row.stage === "ready" && !status;
  /* One offer at a time at the top: the notes first, they are what the recording was made for. */
  const offersWriter = status?.kind === "writer" && status.view.kind === "offer";
  const ears =
    listener && row.stage === "ready" && lines.length ? (
      <DownloadCard testID="speech-card" view={listener} title={t("item.speech.title")} offer={t("item.speech.offer")} arriving={t("item.speech.arriving")} failed={t("item.speech.failed")} safe={t("item.writer.safe")} onGet={() => void service.wantsBetter(id)} />
    ) : null;
  const better =
    state.better === id && !fixed && hasListener && row.stage === "ready" && row.audio && row.correctedAt === undefined ? (
      <Card testID="speech-again" title={t("item.speech.title")} lines={[t("item.speech.here"), t("item.rewrite.body")]}>
        <Button testID="speech-again-go" title={t("item.speech.again")} onPress={() => void service.rewrite(id, row.language).catch((e: unknown) => console.warn("[item]", e))} />
      </Card>
    ) : null;

  const top = (
    <>
      <View style={styles.head}>
        <Text testID="item-heading" accessibilityRole="header" numberOfLines={2} style={[type.title, { color: theme.text }]}>
          {row.title}
        </Text>
        <Text style={[type.mono, { color: theme.text2 }]}>{pageMeta(t, i18n.language, row)}</Text>
        {row.origin === "sample" ? null : (
          <Pressable testID="open-folder" accessibilityRole="button" accessibilityLabel={row.folder ? `${t("folder.title")}: ${row.folder}` : t("folder.add")} onPress={() => setSheet("folder")} style={styles.folder}>
            <Icon name="folder" size={16} color={theme.text2} />
            <Text numberOfLines={1} style={[type.bodySmall, styles.shrink, { color: row.folder ? theme.text : theme.text2 }]}>
              {row.folder ?? t("folder.add")}
            </Text>
          </Pressable>
        )}
      </View>
      {cut ? <Card testID="cut-short" lines={[cut.reason && t(`item.cut.${cut.reason}`, { time: clock(row.durationMs) }), cut.silencedMs >= 1000 && t("item.cut.silenced", { time: clock(cut.silencedMs) })]} /> : null}
      {unread ? <ReadFailed onRetry={onReadAgain} /> : null}
      {made && pages?.unread.length ? <Card testID="unread-pages" lines={[`${pages.unread.map((page) => t("item.page", { page })).join(", ")}: ${t("scan.blank.title")}`]} /> : null}
      {again?.failed ? <Card testID="not-read" lines={[t("item.rewrite.failed")]} /> : null}
      {isUntold(row) ? (
        <Card testID="item-kind" title={t("item.kind.title")} lines={[t("item.kind.body")]}>
          <Button testID="item-kind-dictation" variant="secondary" title={t("item.menu.dictation")} onPress={() => void retake("dictation")} />
          <Button testID="item-kind-talk" variant="secondary" title={t("item.menu.conversation")} onPress={() => void retake("mic")} />
        </Card>
      ) : null}
      {status ? <StatusCard status={status} stopping={state.stopped.has(id)} onRetry={() => (row.stage === "recording" ? service.look() : void service.first(id))} onWrite={() => void service.writeNow(id)} onStop={() => service.stopWriting()} /> : null}
      {walled ? (
        <Card testID="item-walled" title={t("form.free.used", { limit: FREE_DOCUMENTS })} lines={[t("form.free.used.body", { date: freeAgain(i18n.language) })]}>
          <Button testID="item-walled-go" title={t("item.lockedGo")} onPress={() => openPaywall("documents")} />
        </Card>
      ) : null}
      {better}
      {offersWriter ? null : ears}
    </>
  );
  const end = (
    <>
      {fewLeft ? (
        <Text testID="free-left" style={[type.bodySmall, { color: theme.text2 }]}>
          {t("form.free.left", { left, limit: FREE_DOCUMENTS })}
        </Text>
      ) : null}
      {locked ? (
        <Card testID="item-locked" lines={[t("item.locked", { count: locked })]}>
          <Button testID="item-unlock" title={t("item.lockedGo")} onPress={() => openPaywall("fullRecordings")} />
        </Card>
      ) : null}
      {gift ? (
        <Card testID="item-gift" lines={[t("item.gift")]}>
          <Button variant="link" title={t("item.lockedGo")} onPress={() => openPaywall("fullRecordings")} />
        </Card>
      ) : null}
      {offersWriter ? ears : null}
    </>
  );
  const views: { id: ItemView; label: string }[] = [
    ...[...forms].reverse().map((f) => ({ id: f.form, label: t(`form.${f.form}`) })),
    ...(dictated || noted ? [{ id: "base" as const, label: t(dictated ? "form.clean" : "item.notes") }] : []),
    { id: "text", label: t(paper ? "item.paper.text" : dictated ? "item.asSpoken" : "item.section.transcript") },
  ];
  const shown: ItemView = !made ? "text" : (form?.form ?? "base");
  /* Text that slides under the controls needs an edge to slide under. */
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => setScrolled(false), [shown]);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => setScrolled(e.nativeEvent.contentOffset.y > 4), []);
  const page = { row, player, top, end, onLine: show, onScroll };

  return (
    <View testID="item" style={[styles.flex, { backgroundColor: theme.bg, paddingTop: insets.top }]}>
      <Header
        end={
          <>
            <HeaderButton testID="open-share" icon="share" cta label={t("share.title")} onPress={() => setSheet("share")} />
            <HeaderButton testID="open-menu" icon="more" label={t("chats.more")} onPress={() => setSheet("menu")} />
          </>
        }
      />
      <BannerSpacer />
      <View style={[styles.controls, { borderBottomColor: scrolled ? theme.border : "transparent" }]}>
        <View style={[styles.fixed, { maxWidth }]}>
          {other.reading ? <Card testID="other-reading" small title={other.reading.name} lines={[t("home.readingPages", other.reading)]} lead={<ActivityIndicator color={theme.text2} />} end={<IconButton testID="other-cancel" icon="x" label={t("chats.cancel")} onPress={other.cancel} />} /> : null}
          {row.audio ? <PlayerBar player={player} peaks={row.peaks} /> : null}
          {tabbed ? <ViewChips views={views} shown={shown} onShow={setView} onMore={forms.length && missing.length ? chooseForm : undefined} /> : null}
          {tabbed && !forms.length && missing.length && !walled ? <Button testID="make-form" title={t("form.make")} trailing={mayMake ? undefined : <PremiumTag />} onPress={chooseForm} /> : null}
        </View>
      </View>
      <View style={styles.flex}>
        {!made ? (
          <Transcript key="spoken" {...page} lines={lines} marked={marked} pages={pages} onUse={stay} onCorrect={dictated || fixed ? undefined : (no, text) => service.correct(id, no, text)} />
        ) : form ? (
          <Document key={form.form} {...page} form={form} lines={lines} onEdit={(item, change) => learn(service.editForm(id, form.form, item, change))} />
        ) : dictated ? (
          <Transcript key="clean" {...page} lines={clean} marked={marked} onCorrect={fixed ? undefined : (no, text) => learn(service.correct(id, no, text))} onStrike={(no) => service.strike(id, no)} />
        ) : (
          <Notes {...page} written={written!} onTick={(item, done) => service.tick(id, item, done)} onDrop={(item) => service.dropItem(id, item)} />
        )}
      </View>
      {lines.length && writer.kind !== "none" ? (
        <View style={[styles.footer, { borderTopColor: theme.border, paddingBottom: insets.bottom + 8 }]}>
          <Pressable testID="open-ask" accessibilityRole="button" onPress={() => setSheet("ask")} style={[shape.field, styles.ask, { maxWidth, backgroundColor: theme.well, borderColor: theme.border }]}>
            <Text style={[type.body, { color: theme.text3 }]}>{t("item.ask")}</Text>
          </Pressable>
        </View>
      ) : null}
      <AskSheet visible={sheet === "ask"} onClose={closeSheet} service={service} ids={ids} scope={paper ? "paper" : "talk"} place={(l, first) => (first && pages?.shown(pageAt(l.startMs)) ? t("ask.source.page", { page: pageAt(l.startMs) }) : placeIn(t, row, l.startMs))} onSource={showSource} />
      <ShareSheet visible={sheet === "share"} onClose={closeSheet} service={service} row={row} written={written} form={shownForm} onFailed={() => setSheet("share")} />
      <ItemMenu visible={sheet === "menu"} onClose={closeSheet} service={service} row={row} written={written} form={shownForm} writes={writer.kind === "ready"} onRetake={retake} onAddPage={paper && readsPhotos() ? more.scan : undefined} onCompare={paper ? () => setSheet("compare") : undefined} />
      <CompareSheet visible={sheet === "compare"} onClose={closeSheet} service={service} state={state} row={row} flow={other} />
      <PaperSheet flow={other} visible={sheet === null && !word} />
      <PaperSheet flow={more} visible={sheet === null && !word} />
      <FormsSheet visible={sheet === "forms"} onClose={closeSheet} title={t("form.make")} lead={leadGroup(prefs.dictationForm, forms[0]?.form) ?? prefs.leads} without={forms.map((f) => f.form)} onPick={make} />
      <FolderSheet visible={sheet === "folder"} onClose={closeSheet} folders={folders} chosen={row.folder} onPick={(folder) => service.putFolder(id, folder)} />
      <WordSheet
        word={word}
        onAlways={(w) => {
          setWord(null);
          void service.learn(w);
        }}
        onHere={(w) => {
          setWord(null);
          service.onlyHere(w);
        }}
      />
    </View>
  );
}

/** Whose forms come first: those of the profession chosen before. */
const leadGroup = (standing: FormId | "clean" | null, made?: FormId) => (standing && standing !== "clean" ? formOf(standing) : made ? formOf(made) : null)?.group ?? null;

/** Why the recording ended by itself and how much of it was not heard, told once: on the page that opens after it. */
function useCutShort(service: RecordingsService, state: RecordingsState, id: string): RecordingsState["cutShort"] {
  const [cut] = useState(state.cutShort?.id === id ? state.cutShort : null);
  useEffect(() => {
    if (cut) service.seen();
  }, [cut, service]);
  return cut;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  controls: { borderBottomWidth: StyleSheet.hairlineWidth },
  fixed: { width: "100%", alignSelf: "center", paddingHorizontal: 16, paddingBottom: 8, gap: 6 },
  head: { gap: 4 },
  folder: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", maxWidth: "100%", gap: 6, minHeight: MIN_TOUCH },
  shrink: { flexShrink: 1 },
  footer: { paddingHorizontal: 16, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  ask: { width: "100%", alignSelf: "center", justifyContent: "center" },
});
