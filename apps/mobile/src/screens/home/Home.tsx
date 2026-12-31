import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useIsFocused, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { clock, formOf, type FormId } from "@inborn/core";
import { compactChrome, Icon, MIN_TOUCH, radius } from "@inborn/ui";
import { releaseShared } from "../../../modules/share-target";
import { Sheet as ActionSheet, SheetItem } from "../../components/chat/Sheet";
import { IconButton } from "../../components/IconButton";
import { LanguageButton } from "../../components/LanguageButton";
import { ProofDoor } from "../../components/ProofDoor";
import { BannerSpacer } from "../../components/shell/bannerInset";
import { Chip } from "../../components/shell/Chip";
import { MonoLabel } from "../../components/shell/primitives";
import { NotSaved } from "../../components/shell/NotSaved";
import { RenameField } from "../../components/shell/RenameField";
import { Sheet } from "../../components/shell/Sheet";
import { Tile } from "../../components/shell/Tile";
import { readsPhotos } from "../../documents/extract";
import { sharedName } from "../../documents/office";
import { listClipping } from "../../lib/listClipping";
import { deviceNoun } from "../../lib/deviceNoun";
import { useSaving } from "../../lib/saving";
import { afterSheetClose } from "../../lib/sheetHandover";
import { useFontScale, useLargeText, useTheme } from "../../lib/theme";
import { useContentMaxWidth } from "../../lib/useLayout";
import { useUndo } from "../../lib/useUndo";
import { openPaywall, readyForOffer, useLicenceState } from "../../licence";
import { useRecordings } from "../../recordings";
import { folderNamed, foldersOf } from "../../recordings/folders";
import { useLevel } from "../../recordings/useLevel";
import { useWriter } from "../../recordings/useWriter";
import { useAppServices } from "../../services/AppServices";
import { DEV_OPENING } from "../../services/prefsTypes";
import { useType } from "../../services/type";
import { AskSheet } from "../ask/AskSheet";
import { FolderSheet } from "../item/FolderSheet";
import { FormsSheet } from "../item/FormsSheet";
import { AskField } from "./AskField";
import type { First } from "./first";
import { ItemRow } from "./ItemRow";
import { ModelCard } from "./ModelCard";
import { Opening } from "./Opening";
import { PaperSheet } from "./PaperSheet";
import { RecordSheet } from "./RecordSheet";
import { freeAgain, placeIn, rowMeta } from "./meta";
import { TopBar } from "./TopBar";
import { usePaper } from "./usePaper";
import { useRecord } from "./useRecord";

/* The example makes room once there is something of one's own to look at. */
const EXAMPLE_UNTIL = 3;
/* As many folders as fit beside each other in a swipe or two; the rest are one tap further. */
const FOLDERS_SHOWN = 6;

/** The main screen on a phone: ask, four ways to bring something in, and what was kept so far. */
export function Home() {
  const theme = useTheme();
  const type = useType();
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const maxWidth = useContentMaxWidth();
  const { service, state } = useRecordings();
  const { reading, active, newChat, prefs, updatePrefs, arrivals, arrivalsTaken } = useAppServices();
  /* Bought on another screen: what the free documents say here goes at once. */
  useLicenceState();
  const writer = useWriter();
  const large = useLargeText();
  const compact = compactChrome(useFontScale());
  const all = state?.recordings;
  const folders = useMemo(() => foldersOf(all ?? []), [all]);
  const [opened, setOpened] = useState<string | null>(null);
  /* A folder is what is in it: once the last item left, there is nothing open. */
  const folder = opened !== null && folders.includes(opened) ? opened : null;
  const flow = useRecord(folder);
  /* A long file is ready when it is ready; whoever went elsewhere meanwhile is not pulled away from there. */
  const inFront = useIsFocused();
  const front = useRef(inFront);
  useEffect(() => {
    front.current = inFront;
  }, [inFront]);
  const [choosing, setChoosing] = useState(false);
  const [menu, setMenu] = useState<{ id: string; renaming: boolean } | null>(null);
  /* The one sheet of folders: with an item to put somewhere, or without one to open another. */
  const [picking, setPicking] = useState<{ open: boolean; id: string | null }>({ open: false, id: null });
  const [folderMenu, setFolderMenu] = useState<"open" | "renaming" | null>(null);
  const { failed, save, forget } = useSaving();
  const [asking, setAsking] = useState(false);
  const { pending, leaving, failed: notDeleted, request, undo } = useUndo((id) => service?.remove(id));
  const open = useCallback((id: string, line?: number) => router.push({ pathname: "/item/[id]", params: { id, ...(line === undefined ? {} : { line: String(line) }) } }), [router]);
  const openRow = useCallback((id: string) => open(id), [open]);
  const arrive = (id: string | null | undefined) => {
    if (!id || !front.current) return;
    /* Several files at once: the first one opens, the rest wait in the list. */
    front.current = false;
    open(id);
  };
  const paper = usePaper({
    add: async (sheets, language, name, into = folder) => arrive(await service?.addPaper(sheets, language, name, into)),
    importAudio: async (file, into) => arrive(await flow.importAudio(file, into)),
  });
  /* One after the other: the recorder takes in one file at a time. */
  const taking = useRef(Promise.resolve());
  const busy = !service || !!state?.importing || !!paper.reading;
  /* Whoever came with a file sees what becomes of it, not the first screen. */
  const [arrived, setArrived] = useState(false);
  /* What the opening was told to begin with; it starts once this screen is the one in front. */
  const [landing, setLanding] = useState<First | null>(null);
  const [begin, setBegin] = useState<First | null>(null);
  useEffect(() => {
    if (!landing || !inFront || !prefs.openingSeen) return;
    setLanding(null);
    afterSheetClose(() => {
      if (!front.current) return;
      if (landing === "ask") router.push("/chat?focus=1");
      else setBegin(landing);
    });
  }, [landing, inFront, prefs.openingSeen, router]);
  useEffect(() => {
    if (busy || !arrivals.length) return;
    arrivalsTaken();
    setArrived(true);
    /* Whose it is, only the person knows: the folder that happens to be open belongs to somebody else. */
    setOpened(null);
    for (const f of arrivals)
      taking.current = taking.current
        .then(() => paper.take({ uri: f.uri, name: sharedName(f.uri, f.name, f.mimeType), mimeType: f.mimeType }, null))
        .finally(() => releaseShared(f.uri))
        .then(undefined, (e: unknown) => console.warn("[arrival]", e));
  }, [arrivals, busy]);
  const openMenu = useCallback((id: string) => setMenu({ id, renaming: false }), []);
  if (!service || !state) return null;

  const { live, work } = state;
  const device = deviceNoun();
  const arriving = state.importing
    ? { name: state.importing.name, line: t("home.importing", { percent: Math.floor(state.importing.share * 100) }), cancel: service.cancelImport }
    : paper.reading
      ? { name: paper.reading.name, line: t("home.readingPages", { page: paper.reading.page, pages: paper.reading.pages }), cancel: paper.cancel }
      : null;
  const own = state.recordings.filter((r) => r.origin !== "sample").length;
  if (!prefs.openingSeen && (!own || DEV_OPENING) && !arrived && !arrivals.length && !arriving && !live)
    return (
      <Opening
        onSkip={() => updatePrefs({ openingSeen: true })}
        onDone={(first) => {
          if (!front.current) return;
          setLanding(first);
          void readyForOffer().then((offer) => {
            if (!front.current) return;
            if (!offer) return updatePrefs({ openingSeen: true });
            front.current = false;
            openPaywall(undefined, { intro: true });
          });
        }}
      />
    );
  const items = state.recordings.filter((r) => r.id !== pending && !leaving.includes(r.id) && r.id !== live?.id && (folder ? r.folder === folder : r.origin !== "sample" || own < EXAMPLE_UNTIL));
  const fresh = own === 0;
  const chosen = menu && state.recordings.find((r) => r.id === menu.id);
  const closeMenu = () => setMenu(null);
  const first = folders.slice(0, FOLDERS_SHOWN);
  const shown = folder && !first.includes(folder) ? [folder, ...first] : first;
  const filed = picking.id ? (state.recordings.find((r) => r.id === picking.id)?.folder ?? null) : undefined;
  const closeFolderMenu = () => {
    setFolderMenu(null);
    forget();
  };
  const moveFolder = async (to: string | null) => {
    if (folder && to !== folder) {
      await service.renameFolder(folder, to);
      setOpened(to);
    }
    closeFolderMenu();
  };
  const standing = prefs.dictationForm;
  const standingForm = standing && standing !== "clean" ? formOf(standing) : null;
  const stand = (dictationForm: FormId | "clean") => {
    setChoosing(false);
    updatePrefs({ dictationForm });
  };
  const ask = () => {
    if (folder) return setAsking(true);
    /* A new chat that is already open keeps the words typed into it. */
    if (active.id !== null) newChat();
    router.push("/chat?focus=1");
  };
  const start = (what: () => void) => {
    setBegin(null);
    afterSheetClose(what);
  };
  const column = { width: "100%", maxWidth, alignSelf: "center" } as const;

  const top = (
    <View style={[styles.top, fresh ? styles.topNew : null]}>
      {fresh ? (
        <Text accessibilityRole="header" style={[type.display, { color: theme.text }]}>
          {t("home.headline")}
          <Text style={{ color: theme.sealed }}>{`\n${t("home.stays", { device })}`}</Text>
        </Text>
      ) : null}
      {live ? <LiveRecording paused={live.paused} onPress={() => router.push("/recording")} /> : null}
      <AskField testID="home-ask" label={folder ? t("folder.ask") : fresh ? t("home.ask.short") : t("home.ask.long", { device })} onPress={ask} />
      {writer.kind === "ready" ? null : <ModelCard testID="home-model" writer={writer} place="home" />}
      <View style={styles.tiles}>
        {readsPhotos() ? <Tile testID="scan-paper" icon="camera" label={t("home.scan")} disabled={!!arriving} onPress={paper.scan} /> : null}
        <Tile testID="open-file" icon="file" label={t("home.openFile")} disabled={!!arriving} onPress={() => void paper.open()} />
        <Tile testID="record-talk" icon="users" label={t("home.recordTalk")} disabled={!!live} onPress={() => flow.begin("mic")} />
        <Tile testID="dictate" icon="mic" label={t("home.dictate")} disabled={!!live} onPress={() => flow.begin("dictation")} />
      </View>
      {/* Chosen on the first dictation's own page; until then there is nothing to decide here. */}
      {standing && !live ? (
        <View style={styles.standing}>
          <Pressable testID="standing-form" accessibilityRole="button" accessibilityLabel={t("home.form", { form: t(`form.${standing}`) })} onPress={() => setChoosing(true)} style={[styles.pill, { borderColor: theme.border }]}>
            <Text style={[type.bodySmall, { color: theme.text2 }]}>{t(`form.${standing}`)}</Text>
            <Icon name="chevronDown" size={16} color={theme.text3} />
          </Pressable>
          {standingForm && service.documentsLeft() === 0 ? (
            <Text testID="free-until" style={[type.bodySmall, styles.centred, large ? null : styles.until, { color: theme.text2 }]}>
              {t("form.free.until", { date: freeAgain(i18n.language) })}
            </Text>
          ) : null}
        </View>
      ) : null}
      {arriving ? (
        <View testID="importing" style={[styles.importing, { borderColor: theme.border, backgroundColor: theme.surface1 }]}>
          <View style={styles.flex}>
            <Text numberOfLines={1} style={[type.body, { color: theme.text }]}>
              {arriving.name}
            </Text>
            <Text style={[type.mono, { color: theme.text2 }]}>{arriving.line}</Text>
          </View>
          <IconButton testID="cancel-import" icon="x" label={t("chats.cancel")} onPress={arriving.cancel} />
        </View>
      ) : null}
      {items.length || folder ? (
        <View style={styles.listRow}>
          <MonoLabel style={styles.flex}>{t("home.list", { device })}</MonoLabel>
          {folder ? <IconButton testID="folder-menu-open" icon="more" label={t("chats.more")} onPress={() => setFolderMenu("open")} /> : null}
        </View>
      ) : null}
      {folders.length ? (
        <ScrollView testID="folders" horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.chipRow} contentContainerStyle={styles.chips}>
          <Chip testID="folder-all" label={t("folder.all")} on={!folder} onPress={() => setOpened(null)} />
          {shown.map((f) => (
            <Chip key={f} testID={`folder-${f}`} label={f} maxWidth={220} on={f === folder} onPress={() => setOpened(f)} />
          ))}
          {folders.length > shown.length ? <Chip testID="folder-more" label={t("chats.more")} onPress={() => setPicking({ open: true, id: null })} /> : null}
        </ScrollView>
      ) : null}
    </View>
  );

  return (
    <View testID="home" style={[styles.flex, { backgroundColor: theme.bg, paddingTop: insets.top }]}>
      <TopBar>
        {state.recordings.length ? <IconButton testID="open-search" icon="search" label={t("chats.search")} onPress={() => router.push("/search")} /> : null}
        <LanguageButton compact={compact || !fresh} />
        <IconButton testID="open-settings" icon="settings" label={t("settings.title")} onPress={() => router.push("/settings")} />
      </TopBar>
      <BannerSpacer />
      <FlatList
        keyboardShouldPersistTaps="handled"
        {...listClipping}
        data={items}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={top}
        renderItem={({ item }) => <ItemRow row={item} meta={rowMeta(t, i18n.language, item, { live, work }, !!folder)} onOpen={openRow} onMenu={openMenu} onDelete={request} />}
        contentContainerStyle={[styles.list, column]}
      />
      {/* The one number every private app should be able to show; it opens the proof. */}
      <View style={[styles.foot, { borderTopColor: theme.border, backgroundColor: theme.surface1, paddingBottom: insets.bottom }]}>
        <View style={column}>
          <ProofDoor testID="open-proof" reading={reading} />
        </View>
      </View>
      {pending || notDeleted ? (
        <View testID="undo-toast" style={[styles.toast, { backgroundColor: theme.surface2, borderColor: theme.border, bottom: insets.bottom + 68 }]}>
          <Text numberOfLines={1} style={[type.body, styles.flex, { color: theme.text }]}>
            {pending ? t("home.deleted") : t("vault.error.unknown")}
          </Text>
          {pending ? (
            <Pressable testID="undo" accessibilityRole="button" onPress={undo} style={styles.undo}>
              <Text style={[type.body, type.strong, { color: theme.sealed }]}>{t("chats.undo")}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <ActionSheet testID="begin" visible={!!begin && inFront} onClose={() => setBegin(null)} title={begin ? t(`opening.first.${begin}`) : ""}>
        {begin === "paper" ? (
          <>
            {readsPhotos() ? <SheetItem testID="begin-scan" label={t("home.scan")} onPress={() => start(paper.scan)} /> : null}
            <SheetItem testID="begin-file" label={t("home.openFile")} onPress={() => start(() => void paper.open())} />
          </>
        ) : (
          <>
            <SheetItem testID="begin-dictate" label={t("home.dictate")} onPress={() => start(() => flow.begin("dictation"))} />
            <SheetItem testID="begin-talk" label={t("home.recordTalk")} onPress={() => start(() => flow.begin("mic"))} />
          </>
        )}
      </ActionSheet>
      <RecordSheet flow={flow} visible={inFront} onOpenFile={() => void paper.open()} />
      <PaperSheet flow={paper} visible={inFront} />
      <FormsSheet visible={choosing} onClose={() => setChoosing(false)} title={t("home.formTitle")} lead={standingForm?.group ?? prefs.leads} chosen={standing} onPick={stand} onClean={() => stand("clean")} />
      <Sheet visible={!!chosen} onClose={closeMenu} title={chosen?.title} testID="item-menu">
        {chosen && menu.renaming ? (
          <RenameField
            testID="item-title"
            of={chosen.id}
            value={chosen.title}
            onCancel={closeMenu}
            onSave={(title) => service.rename(chosen.id, title).then(closeMenu)}
          />
        ) : chosen ? (
          <View>
            <SheetItem testID="item-rename" label={t("chats.rename")} onPress={() => setMenu({ id: chosen.id, renaming: true })} />
            {chosen.origin !== "sample" ? (
              <SheetItem
                testID="item-folder"
                label={t(chosen.folder ? "folder.title" : "folder.add")}
                trailing={chosen.folder ? <Text style={[type.bodySmall, { color: theme.text2 }]}>{chosen.folder}</Text> : null}
                onPress={() => {
                  closeMenu();
                  afterSheetClose(() => setPicking({ open: true, id: chosen.id }));
                }}
              />
            ) : null}
            <SheetItem
              testID="item-delete"
              label={t("chats.delete")}
              danger
              onPress={() => {
                closeMenu();
                request(chosen.id);
              }}
            />
          </View>
        ) : null}
      </Sheet>
      <FolderSheet
        visible={picking.open}
        onClose={() => setPicking((p) => ({ ...p, open: false }))}
        folders={folders}
        chosen={filed}
        onPick={(f) => (picking.id ? service.putFolder(picking.id, f) : setOpened(f))}
      />
      <Sheet visible={!!folderMenu && !!folder} onClose={closeFolderMenu} title={folder ?? undefined} testID="folder-menu">
        {folder && folderMenu === "renaming" ? (
          <RenameField testID="folder-title" label={t("folder.name")} value={folder} onCancel={closeFolderMenu} onSave={(name) => moveFolder(folderNamed(name, folders.filter((f) => f !== folder)))} />
        ) : (
          <View>
            <SheetItem testID="folder-rename" label={t("chats.rename")} onPress={() => setFolderMenu("renaming")} />
            <SheetItem testID="folder-remove" label={t("folder.remove")} hint={t("folder.removeHint")} onPress={() => void save(() => moveFolder(null))} />
            <NotSaved shown={failed} />
          </View>
        )}
      </Sheet>
      {folder ? (
        <AskSheet
          key={folder}
          visible={asking}
          onClose={() => setAsking(false)}
          service={service}
          ids={items.map((r) => r.id)}
          scope="folder"
          place={(l) => {
            const r = items.find((i) => i.id === l.recordingId);
            return r ? placeIn(t, r, l.startMs) : "";
          }}
          from={(l) => items.find((r) => r.id === l.recordingId)?.title ?? ""}
          onSource={(l) => {
            setAsking(false);
            afterSheetClose(() => open(l.recordingId, l.no));
          }}
        />
      ) : null}
    </View>
  );
}

function LiveRecording({ paused, onPress }: { paused: boolean; onPress: () => void }) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const { ms } = useLevel();
  return (
    <Pressable testID="live-recording" accessibilityRole="button" onPress={onPress} style={[styles.live, { borderColor: theme.border, backgroundColor: theme.surface1 }]}>
      <View style={[styles.dot, { backgroundColor: paused ? theme.text3 : theme.danger }]} />
      <Text style={[type.body, type.strong, { color: theme.text }]}>{t(paused ? "recorder.paused" : "recorder.recording")}</Text>
      <Text style={[type.mono, { color: theme.text2 }]}>{clock(ms)}</Text>
      <Icon name="chevronRight" size={18} color={theme.text3} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { paddingHorizontal: 16, paddingBottom: 24, flexGrow: 1 },
  top: { gap: 16, paddingTop: 12 },
  topNew: { paddingTop: 16 },
  centred: { textAlign: "center" },
  standing: { alignItems: "center", gap: 4 },
  until: { maxWidth: 320 },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: MIN_TOUCH, maxWidth: "100%", paddingHorizontal: 16, borderWidth: 1, borderRadius: radius.pill },
  chipRow: { marginHorizontal: -16, flexGrow: 0 },
  chips: { gap: 8, paddingHorizontal: 16 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  importing: { flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingVertical: 8, borderWidth: 1, borderRadius: radius.card },
  listRow: { flexDirection: "row", alignItems: "center", minHeight: 28 },
  live: { flexDirection: "row", alignItems: "center", alignSelf: "center", gap: 10, minHeight: 56, paddingHorizontal: 20, borderWidth: 1, borderRadius: radius.pill },
  dot: { width: 10, height: 10, borderRadius: 5 },
  foot: { borderTopWidth: StyleSheet.hairlineWidth },
  toast: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, minHeight: 48, borderWidth: 1, borderRadius: radius.control },
  undo: { minHeight: MIN_TOUCH, justifyContent: "center" },
});
