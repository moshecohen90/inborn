import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FlatList, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "../../services/theme";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BannerSpacer } from "../../components/shell/bannerInset";
import { radius } from "@inborn/ui";
import { formatBytes, isSearchable, type DocumentRecord } from "@inborn/core";
import { writeDevResult } from "../../adapters/devModel";
import { ocrEngine } from "../../../modules/doc-extract";
import { DEV_AUTOASK, DEV_AUTOINDEX } from "../../documents/devFlags";
import { readsPhotos } from "../../documents/extract";
import { deleteFile, devFileUri, sizeOf } from "../../documents/files";
import { listClipping } from "../../lib/listClipping";
import { afterSheetClose } from "../../lib/sheetHandover";
import { useLargeText } from "../../lib/theme";
import { useContentMaxWidth } from "../../lib/useLayout";
import { useUndo } from "../../lib/useUndo";
import { useDocuments } from "../../documents/hooks";
import { PICK_TYPES, pickedName, sniffPicked } from "../../documents/office";
import { chooseFile } from "../../documents/chooseFile";
import { planDrop } from "../../documents/dropped";
import { openDropped } from "../../documents/drop";
import { droppedPaths, subscribeDroppedPaths, takeDroppedPaths } from "../../documents/dropQueue";
import { useVault } from "../../vault";
import { AskDocuments, type AskOutcome } from "./AskDocuments";
import { DocumentDetails } from "./DocumentDetails";
import { DocumentRow } from "./DocumentRow";
import { font } from "../../services/type";
import { Actions } from "../../components/shell/primitives";
import { isolateName, nameLine } from "../../lib/fileNames";

export interface DocumentsScreenProps {
  onClose: () => void;
}

/** S40 Document library: documents with state, add file, ask about selected, details. */
export function DocumentsScreen({ onClose }: DocumentsScreenProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const contentMax = useContentMaxWidth();
  const largeText = useLargeText();
  const { library, state } = useDocuments();
  const { pending, leaving, failed: notDeleted, request, undo } = useUndo((id) => library.remove(id));
  const documents = state.documents.filter((d) => d.id !== pending && !leaving.includes(d.id));
  const { vault } = useVault();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [details, setDetails] = useState<DocumentRecord | null>(null);
  const [ask, setAsk] = useState<{ docs: DocumentRecord[]; auto?: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const devDone = useRef(false);
  const devResults = useRef<Record<string, unknown>>({});

  useEffect(() => {
    void library.ready();
  }, [library]);

  useEffect(() => vault.recheckSpace(), [vault]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const importUri = useCallback(
    async (uri: string, name: string) => {
      const doc = await library.importFile(uri, name);
      if (doc.status === "failed" || doc.status === "empty") setToast(t(`documents.error.${doc.error ?? doc.status}`, { defaultValue: doc.error ?? doc.status }));
      return doc;
    },
    [library, t],
  );

  /* Headless proof: import fixtures pushed into the document directory, then ask over them. The flags are bundle-time and never set for a store build, so a Release simulator build can run it too. */
  useEffect(() => {
    if (devDone.current || (!DEV_AUTOINDEX.length && !DEV_AUTOASK)) return;
    devDone.current = true;
    void (async () => {
      await library.ready();
      const started = Date.now();
      for (const name of DEV_AUTOINDEX) await importUri(devFileUri(name), name);
      const wait = () =>
        new Promise<void>((resolve) => {
          const check = () => {
            const s = library.state();
            if (s.documents.every((d) => d.status !== "queued" && d.status !== "indexing")) resolve();
            else setTimeout(check, 500);
          };
          check();
        });
      await wait();
      const docs = library.state().documents.map((d) => ({ name: d.name, kind: d.kind, status: d.status, pages: d.pages, indexedPages: d.indexedPages, chunks: d.chunkCount, language: d.language, flagged: d.flaggedLines, ocrPages: d.ocrPages, error: d.error, uri: d.uri, bytesOnDisk: d.uri ? sizeOf(d.uri) : 0 }));
      devResults.current = { indexMs: Date.now() - started, store: library.state().storeKind, docs, ocrEngine: ocrEngine() };
      writeDevResult(devResults.current);
      if (DEV_AUTOASK) setAsk({ docs: library.state().documents.filter(isSearchable), auto: DEV_AUTOASK });
    })();
  }, [library, importUri]);

  const onDevResult = (r: AskOutcome) => {
    if (!DEV_AUTOINDEX.length && !DEV_AUTOASK) return;
    writeDevResult({ ...devResults.current, ask: r });
  };

  const pickAndImport = async () => {
    try {
      const picked = await chooseFile(PICK_TYPES);
      if (!picked) return;
      const name = pickedName(picked.uri, picked.name);
      try {
        const kind = sniffPicked(picked.uri, name);
        if (kind === "image" && !readsPhotos()) return setToast(t("documents.error.unsupported"));
        await importUri(picked.uri, name);
      } finally {
        /* The iPhone hands over a copy of its own, which nothing else deletes. */
        if (Platform.OS === "ios") deleteFile(picked.uri);
      }
    } catch (e: unknown) {
      console.warn("[documents] pick", e);
    }
  };

  /* §8.9, gap 30: files dropped on the desktop window land here, whichever screen was up when they were dropped. */
  const waiting = useSyncExternalStore(subscribeDroppedPaths, droppedPaths, () => droppedPaths());
  const importing = useRef(false);
  useEffect(() => {
    if (!waiting.length || importing.current) return;
    importing.current = true;
    void (async () => {
      try {
        const paths = takeDroppedPaths();
        const opened = (await Promise.all(paths.map(openDropped))).filter((o): o is NonNullable<typeof o> => o !== null);
        const plan = planDrop(opened);
        const byPath = new Map(opened.map((o) => [o.path, o.uri]));
        for (const file of plan.accept) {
          const uri = byPath.get(file.path);
          if (uri) await importUri(uri, file.name);
        }
        /* Say what was left out rather than letting a file vanish into the window (the drop is a gesture, not a dialog). */
        if (plan.rejected.length) setToast(t("documents.drop.skipped", { names: plan.rejected.map((name) => isolateName(name)).join(", ") }));
      } finally {
        importing.current = false;
      }
    })();
  }, [waiting, importUri, t]);

  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const askSelected = () => {
    const docs = documents.filter((d) => selected.has(d.id) && isSearchable(d));
    if (docs.length) setAsk({ docs });
  };

  const totalBytes = documents.reduce((n, d) => n + d.bytes, 0);

  return (
    <View testID="documents-screen" style={[styles.root, { backgroundColor: theme.bg, paddingTop: insets.top }]}>
      <View style={[styles.stack, { maxWidth: contentMax }]}>
      <View style={styles.header}>
        {/* "Schließen" and "Datei hinzufügen" are never the same width, so a title between them drifts (QA F245); it is centred on the bar instead. */}
        {largeText ? null : (
          <View pointerEvents="none" style={styles.titleWrap}>
            <Text numberOfLines={1} style={[styles.title, { color: theme.text }]}>{t("documents.title")}</Text>
          </View>
        )}
        <Pressable testID="documents-close" accessibilityRole="button" onPress={onClose} style={styles.headerBtn}>
          <Text style={[styles.headerBtnText, { color: theme.text2 }]}>{t("documents.close")}</Text>
        </Pressable>
        <Pressable testID="documents-add" accessibilityRole="button" onPress={pickAndImport} style={styles.headerBtn}>
          <Text style={[styles.headerBtnText, styles.right, { color: theme.text }]}>{t("documents.add")}</Text>
        </Pressable>
      </View>
      {largeText ? <Text style={[styles.title, { color: theme.text }]}>{t("documents.title")}</Text> : null}
      <BannerSpacer />
      {documents.length ? <Text style={[styles.mono, styles.centered, { color: theme.text3 }]}>{t("documents.storage", { count: documents.length, size: formatBytes(totalBytes) })}</Text> : null}
      {documents.length ? null : (
        <View testID="documents-empty" style={styles.empty}>
          <Text style={[styles.emptyTitle, { color: theme.text }]}>{t("documents.empty.title")}</Text>
          <Text style={[styles.body, styles.centered, { color: theme.text2 }]}>{t("documents.empty.hint")}</Text>
        </View>
      )}
      <FlatList
        keyboardShouldPersistTaps="handled"
        {...listClipping}
        data={documents}
        keyExtractor={(d) => d.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <DocumentRow
            doc={item}
            progress={state.progress.get(item.id)}
            theme={theme}
            selected={selected.has(item.id)}
            onPress={() => setDetails(item)}
            onToggleSelect={() => toggle(item.id)}
            onCancel={() => library.cancel(item.id)}
            onResume={() => library.resume(item.id)}
          />
        )}
      />
      {documents.length ? (
        <View style={[styles.footer, { borderColor: theme.border, paddingBottom: insets.bottom + 12 }]}>
          <Actions>
            <Pressable
              testID="documents-ask-selected"
              accessibilityRole="button"
              disabled={!selected.size}
              onPress={askSelected}
              style={[styles.btn, { backgroundColor: selected.size ? theme.ctaFill : theme.surface2 }]}
            >
              <Text style={[styles.btnText, { color: selected.size ? theme.ctaText : theme.text3 }]}>{t("documents.askSelected", { count: selected.size })}</Text>
            </Pressable>
          </Actions>
          <Text style={[styles.mono, styles.centered, { color: theme.text3 }]}>{t("documents.onDevice")}</Text>
        </View>
      ) : null}
      </View>
      {toast ? (
        <View style={[styles.toast, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
          <Text style={[styles.body, { color: theme.text }, nameLine(toast)]}>{toast}</Text>
        </View>
      ) : pending || notDeleted ? (
        <View testID="undo-toast" style={[styles.toast, styles.undoToast, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
          <Text style={[styles.body, styles.flex, { color: theme.text }]}>{pending ? t("documents.deleted") : t("vault.error.unknown")}</Text>
          {pending ? (
            <Pressable testID="undo" accessibilityRole="button" onPress={undo} style={styles.undo}>
              <Text style={[styles.btnText, { color: theme.sealed }]}>{t("chats.undo")}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {details ? (
        <DocumentDetails
          doc={library.document(details.id) ?? details}
          theme={theme}
          ocrEngine={ocrEngine()}
          onClose={() => setDetails(null)}
          onAsk={() => {
            const d = library.document(details.id);
            setDetails(null);
            if (d) afterSheetClose(() => setAsk({ docs: [d] }));
          }}
          onDelete={() => {
            const id = details.id;
            setDetails(null);
            setSelected((s) => {
              const next = new Set(s);
              next.delete(id);
              return next;
            });
            setToast(null);
            request(id);
          }}
        />
      ) : null}
      {ask ? (
        <AskDocuments
          docs={ask.docs}
          theme={theme}
          autoQuestion={ask.auto}
          onResult={onDevResult}
          onClose={() => setAsk(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  stack: { flex: 1, width: "100%", alignSelf: "center" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, minHeight: 48 },
  headerBtn: { minWidth: 64, minHeight: 48, justifyContent: "center" },
  headerBtnText: { ...font("sans"), fontSize: 16 },
  right: { textAlign: "right" },
  title: { ...font("sans", "600"), fontSize: 17, textAlign: "center" },
  titleWrap: { position: "absolute", left: 72, right: 72, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  mono: { ...font("mono"), fontSize: 11, letterSpacing: 0.5 },
  /* A token longer than the window (a German compound, the pseudo locale) breaks inside the line instead of widening the page (F392). */
  centered: { textAlign: "center", paddingTop: 4, ...(Platform.OS === "web" ? ({ overflowWrap: "anywhere" } as object) : null) },
  body: { ...font("sans"), fontSize: 14, lineHeight: 20 },
  list: { paddingHorizontal: 12, paddingBottom: 12, gap: 8, flexGrow: 1 },
  empty: { paddingVertical: 32, paddingHorizontal: 24, alignItems: "center", gap: 8 },
  emptyTitle: { ...font("sans", "600"), fontSize: 20 },
  footer: { padding: 12, borderTopWidth: 1, gap: 6 },
  btn: { minHeight: 48, borderRadius: radius.control, alignItems: "center", justifyContent: "center" },
  btnText: { ...font("sans", "600"), fontSize: 16 },
  toast: { position: "absolute", left: 16, right: 16, bottom: 96, padding: 12, borderRadius: radius.card, borderWidth: 1 },
  undoToast: { flexDirection: "row", alignItems: "center", gap: 12 },
  undo: { minHeight: 48, justifyContent: "center" },
});
