import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useIsFocused, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { clock, formatBytes, formOf, type FormId } from "@inborn/core";
import { Icon, MIN_TOUCH, radius, type IconName } from "@inborn/ui";
import { releaseShared } from "../../../modules/share-target";
import { SheetItem } from "../../components/chat/Sheet";
import { BannerSpacer } from "../../components/shell/bannerInset";
import { Chip } from "../../components/shell/Chip";
import { MonoLabel } from "../../components/shell/primitives";
import { NotSaved } from "../../components/shell/NotSaved";
import { RenameField } from "../../components/shell/RenameField";
import { Sheet } from "../../components/shell/Sheet";
import { readsPhotos } from "../../documents/extract";
import { sharedName } from "../../documents/office";
import { listClipping } from "../../lib/listClipping";
import { useSaving } from "../../lib/saving";
import { afterSheetClose } from "../../lib/sheetHandover";
import { useLargeText, useTheme } from "../../lib/theme";
import { useContentMaxWidth } from "../../lib/useLayout";
import { useUndo } from "../../lib/useUndo";
import { openPaywall, useLicenceState } from "../../licence";
import { useRecordings } from "../../recordings";
import { folderNamed, foldersOf } from "../../recordings/folders";
import { useLevel } from "../../recordings/useLevel";
import { useAppServices } from "../../services/AppServices";
import { DEV_OPENING } from "../../services/prefsTypes";
import { useType } from "../../services/type";
import { AskRow } from "../ask/AskRow";
import { AskSheet } from "../ask/AskSheet";
import { FolderSheet } from "../item/FolderSheet";
import { FormsSheet } from "../item/FormsSheet";
import { ItemRow } from "./ItemRow";
import { Opening } from "./Opening";
import { PaperSheet } from "./PaperSheet";
import { RecordButton } from "./RecordButton";
import { RecordSheet } from "./RecordSheet";
import { freeAgain, placeIn, rowMeta } from "./meta";
import { byProfession, leadFirst } from "./samples";
import { TopBar } from "./TopBar";
import { usePaper } from "./usePaper";
import { useRecord } from "./useRecord";

/* The example makes room once there is something of one's own to look at. */
const EXAMPLE_UNTIL = 3;
/* As many folders as fit beside each other in a swipe or two; the rest are one tap further. */
const FOLDERS_SHOWN = 6;

/** The first screen on a phone: one thing to do, and what was kept so far. */
export function Home() {
  const theme = useTheme();
  const type = useType();
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const maxWidth = useContentMaxWidth();
  const { service, state } = useRecordings();
  const { meter, prefs, updatePrefs, arrivals, arrivalsTaken } = useAppServices();
  /* Bought on another screen: what the free documents say here goes at once. */
  const { manager: licence } = useLicenceState();
  const large = useLargeText();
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
  const samples = useMemo(() => (prefs.openingSeen || !service ? null : byProfession(service.samples())), [prefs.openingSeen, service, all]);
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
  const arriving = state.importing
    ? { name: state.importing.name, line: t("home.importing", { percent: Math.floor(state.importing.share * 100) }), cancel: service.cancelImport }
    : paper.reading
      ? { name: paper.reading.name, line: t("home.readingPages", { page: paper.reading.page, pages: paper.reading.pages }), cancel: paper.cancel }
      : null;
  const own = state.recordings.filter((r) => r.origin !== "sample").length;
  if (samples && (!own || DEV_OPENING) && !arrived && !arrivals.length && !arriving && !live)
    return (
      <Opening
        service={service}
        samples={samples}
        leads={prefs.leads}
        onLeads={(leads) => updatePrefs({ leads })}
        onNext={() => {
          if (!front.current) return;
          if (!licence?.store || !licence.offers().length) return updatePrefs({ openingSeen: true });
          front.current = false;
          openPaywall(undefined, { intro: true });
        }}
      />
    );
  const listed = state.recordings.filter((r) => r.id !== pending && !leaving.includes(r.id) && r.id !== live?.id && (folder ? r.folder === folder : r.origin !== "sample" || own < EXAMPLE_UNTIL));
  const items = leadFirst(listed, prefs.leads);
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
  const column = { width: "100%", maxWidth, alignSelf: "center" } as const;

  const top = (
    <View style={styles.top}>
      {fresh ? (
        <View style={styles.intro}>
          <Text accessibilityRole="header" style={[type.display, styles.centred, { color: theme.text }]}>
            {t("home.headline")}
          </Text>
          <Text style={[type.body, styles.centred, styles.sub, { color: theme.text2 }]}>{t("home.sub")}</Text>
        </View>
      ) : null}
      {live ? <LiveRecording paused={live.paused} onPress={() => router.push("/recording")} /> : <RecordButton size={fresh ? 120 : 88} label={t("home.dictate")} onPress={() => flow.begin("dictation")} />}
      {/* Chosen on the first dictation's own page; until then there is nothing to decide here. */}
      {(standing || folder) && !live ? (
        <View style={styles.standing}>
          <View style={styles.pills}>
            {standing ? (
              <Pressable testID="standing-form" accessibilityRole="button" accessibilityLabel={t("home.form", { form: t(`form.${standing}`) })} onPress={() => setChoosing(true)} style={[styles.pill, { borderColor: theme.border }]}>
                <Text style={[type.bodySmall, { color: theme.text2 }]}>{t(`form.${standing}`)}</Text>
                <Icon name="chevronDown" size={16} color={theme.text3} />
              </Pressable>
            ) : null}
            {folder ? (
              <Pressable testID="leave-folder" accessibilityRole="button" accessibilityLabel={t("folder.leave", { folder })} onPress={() => setOpened(null)} style={[styles.pill, { borderColor: theme.border }]}>
                <Icon name="folder" size={16} color={theme.text2} />
                <Text numberOfLines={1} style={[type.bodySmall, styles.pillText, { color: theme.text }]}>
                  {folder}
                </Text>
                <Icon name="x" size={16} color={theme.text3} />
              </Pressable>
            ) : null}
          </View>
          {standingForm && service.documentsLeft() === 0 ? (
            <Text testID="free-until" style={[type.bodySmall, styles.centred, large ? null : styles.until, { color: theme.text2 }]}>
              {t("form.free.until", { date: freeAgain(i18n.language) })}
            </Text>
          ) : null}
        </View>
      ) : null}
      {fresh ? <Text style={[type.bodySmall, styles.centred, { color: theme.text2 }]}>{t("home.airplane")}</Text> : null}
      <View style={styles.tiles}>
        <Tile testID="record-talk" icon="users" label={t("home.recordTalk")} disabled={!!live} onPress={() => flow.begin("mic")} />
        {readsPhotos() ? <Tile testID="scan-paper" icon="camera" label={t("home.scan")} onPress={paper.scan} /> : null}
        <Tile testID="open-file" icon="file" label={t("home.openFile")} disabled={!!arriving} onPress={() => void paper.open()} />
        <Tile testID="open-chat" icon="message" label={t("home.ask")} onPress={() => router.push("/chat")} />
      </View>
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
      {items.length ? <MonoLabel style={styles.listLabel}>{t("home.list")}</MonoLabel> : null}
      {folders.length ? (
        <ScrollView testID="folders" horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.chipRow} contentContainerStyle={styles.chips}>
          <Chip testID="folder-all" label={t("folder.all")} on={!folder} onPress={() => setOpened(null)} />
          {shown.map((f) => (
            <Chip key={f} testID={`folder-${f}`} label={f} maxWidth={220} on={f === folder} onPress={() => setOpened(f)} />
          ))}
          {folders.length > shown.length ? <Chip testID="folder-more" label={t("chats.more")} onPress={() => setPicking({ open: true, id: null })} /> : null}
        </ScrollView>
      ) : null}
      {folder ? (
        <View style={styles.folderRow}>
          <View style={styles.flex}>
            <AskRow testID="ask-folder" label={t("folder.ask")} onAsk={() => setAsking(true)} />
          </View>
          <IconButton testID="folder-menu-open" icon="more" label={t("chats.more")} onPress={() => setFolderMenu("open")} />
        </View>
      ) : null}
    </View>
  );

  return (
    <View testID="home" style={[styles.flex, { backgroundColor: theme.bg, paddingTop: insets.top }]}>
      <TopBar>
        {state.recordings.length ? <IconButton testID="open-search" icon="search" label={t("chats.search")} onPress={() => router.push("/search")} /> : null}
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
      <Pressable testID="open-proof" accessibilityRole="button" onPress={() => router.push("/proof")} style={[styles.footer, { borderTopColor: theme.border, paddingBottom: Math.max(insets.bottom, 12) }]}>
        <Text style={[type.mono, styles.centred, { color: theme.text3 }]}>{meter.measured && meter.out === 0 ? t("home.sentNothing") : t("home.sent", { sent: meter.measured ? formatBytes(meter.out) : t("storage.durable.state.unknown") })}</Text>
      </Pressable>
      {pending || notDeleted ? (
        <View testID="undo-toast" style={[styles.toast, { backgroundColor: theme.surface2, borderColor: theme.border, bottom: insets.bottom + 56 }]}>
          <Text numberOfLines={1} style={[type.body, styles.flex, { color: theme.text }]}>
            {pending ? t("home.deleted") : t("vault.error.unknown")}
          </Text>
          {pending ? (
            <Pressable testID="undo" accessibilityRole="button" onPress={undo} style={styles.undo}>
              <Text style={[type.body, type.strong, { color: theme.accent }]}>{t("chats.undo")}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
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

function Tile({ icon, label, onPress, disabled, testID }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; testID: string }) {
  const theme = useTheme();
  const type = useType();
  const large = useLargeText();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, large ? styles.wide : null, { borderColor: theme.border, backgroundColor: pressed ? theme.surface2 : theme.surface1, opacity: disabled ? 0.4 : 1 }]}
    >
      <Icon name={icon} size={20} color={theme.text2} />
      <Text style={[type.bodySmall, styles.flex, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

function IconButton({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID: string }) {
  const theme = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.iconButton}>
      <Icon name={icon} size={22} color={theme.text2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  iconButton: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: "center", justifyContent: "center" },
  list: { paddingHorizontal: 16, paddingBottom: 96, flexGrow: 1 },
  top: { gap: 20, paddingTop: 24 },
  intro: { gap: 8 },
  centred: { textAlign: "center" },
  sub: { maxWidth: 480, alignSelf: "center" },
  standing: { alignItems: "center", gap: 4 },
  until: { maxWidth: 320 },
  pills: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: MIN_TOUCH, maxWidth: "100%", paddingHorizontal: 16, borderWidth: 1, borderRadius: radius.pill },
  pillText: { flexShrink: 1 },
  chipRow: { marginHorizontal: -16, flexGrow: 0 },
  chips: { gap: 8, paddingHorizontal: 16 },
  folderRow: { flexDirection: "row", alignItems: "center" },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  tile: { flexGrow: 1, flexBasis: "45%", minHeight: 56, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 14, borderWidth: 1, borderRadius: radius.card },
  wide: { flexBasis: "100%" },
  importing: { flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingVertical: 8, borderWidth: 1, borderRadius: radius.card },
  listLabel: { paddingTop: 8 },
  live: { flexDirection: "row", alignItems: "center", alignSelf: "center", gap: 10, minHeight: 56, paddingHorizontal: 20, borderWidth: 1, borderRadius: radius.pill },
  dot: { width: 10, height: 10, borderRadius: 5 },
  footer: { alignItems: "center", justifyContent: "center", paddingTop: 12, minHeight: MIN_TOUCH, borderTopWidth: StyleSheet.hairlineWidth },
  toast: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, minHeight: 48, borderWidth: 1, borderRadius: radius.control },
  undo: { minHeight: MIN_TOUCH, justifyContent: "center" },
});
