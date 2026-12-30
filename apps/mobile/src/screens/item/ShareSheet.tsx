import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { exportRecording, formOf, isDictated, isPaper, safeFilename, UNPLACED, type NoteKind, type Recording, type RecordingForm, type RecordingFormat } from "@inborn/core";
import { Sheet, SheetItem } from "../../components/chat/Sheet";
import { PremiumTag } from "../../components/shell/PremiumTag";
import { Button } from "../../components/shell/primitives";
import { copyText } from "../../lib/clipboard";
import { afterSheetClose } from "../../lib/sheetHandover";
import { canSave, saveAudio, saveFile, shareAudio, shareFile } from "../../lib/share";
import { useTheme } from "../../lib/theme";
import { openPaywall, useEntitlement } from "../../licence";
import type { RecordingsService, Written } from "../../recordings/service";
import { useType } from "../../services/type";
import { formSectionKey } from "./Document";
import { sectionKey } from "./Notes";

interface Props {
  visible: boolean;
  onClose: () => void;
  service: RecordingsService;
  row: Recording;
  written: Written | null;
  /** The document on the screen; it goes out instead of the notes and the text. */
  form: RecordingForm | null;
  /** It did not go out: the sheet comes back and says so. */
  onFailed: () => void;
}

type What = RecordingFormat | "audio";
type Saved = "yes" | "failed" | null;

/** Everything that can leave this item, and only by a tap here. Where a file can also stay on the phone, the sheet asks which of the two. */
export function ShareSheet({ visible, onClose, service, row, written, form, onFailed }: Props) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const { can } = useEntitlement();
  const [copied, setCopied] = useState(false);
  const [what, setWhat] = useState<What | null>(null);
  const [saved, setSaved] = useState<Saved>(null);
  const [failed, setFailed] = useState(false);
  const paper = isPaper(row);
  const files = can("exportFiles");
  const lines = written?.lines ?? [];
  const notes = written?.notes ?? null;
  const document = form && form.coveredMs > 0 ? form : null;
  const said: readonly { check?: boolean }[] = document?.items ?? (isDictated(row) ? lines : []);
  const open = said.filter((i) => i.check).length;
  const word = (kind: NoteKind) => t(sectionKey(paper, kind));
  const make = (format: RecordingFormat, notesOnly = false) =>
    exportRecording(
      {
        recording: row,
        notes,
        lines,
        notesOnly,
        form: document && {
          name: t(`form.${document.form}`),
          sections: [...(formOf(document.form)?.sections.map((s) => s.id) ?? []), UNPLACED].map((id) => ({ title: t(formSectionKey(document.form, id)), items: document.items.filter((i) => i.section === id) })),
        },
        words: {
          tasks: word("task"),
          decisions: word("decision"),
          dates: word("date"),
          points: word("point"),
          transcript: t(paper ? "item.paper.text" : "item.section.transcript"),
          aiNotice: t(paper ? "item.paper.aiNotice" : "item.aiNotice"),
          page: (n) => t("item.page", { page: n }),
        },
      },
      format,
    );
  const close = () => {
    setCopied(false);
    setWhat(null);
    setSaved(null);
    setFailed(false);
    onClose();
  };
  const leave = (go: () => void) => () => {
    close();
    afterSheetClose(go);
  };
  const copy = async () => {
    setFailed(false);
    try {
      await copyText(String(make("text", !!notes).body));
      setCopied(true);
    } catch (e: unknown) {
      warn(e);
      setFailed(true);
    }
  };
  const { audio } = row;
  const audioName = safeFilename(row.title, "recording");
  const hand = async (it: What) => {
    try {
      if (it !== "audio") await shareFile(make(it), t("share.title"), row.id);
      else if (audio) await shareAudio(service.path(audio), audioName, t("share.title"), row.id);
    } catch (e: unknown) {
      warn(e);
      setFailed(true);
      onFailed();
    }
  };
  const send = (it: What) => leave(() => void hand(it));
  const save = async (it: What) => {
    setSaved(null);
    try {
      if (it !== "audio" ? await saveFile(make(it)) : audio && (await saveAudio(service.path(audio), audioName))) setSaved("yes");
    } catch (e: unknown) {
      warn(e);
      setSaved("failed");
    }
  };
  const take = (it: What) => (canSave() ? () => setWhat(it) : send(it));
  const premium = (format: RecordingFormat) => (files ? take(format) : leave(() => openPaywall("exportFiles")));
  const tag = files ? null : <PremiumTag />;
  const problem = failed ? (
    <Text testID="share-failed" accessibilityRole="alert" style={[type.bodySmall, styles.open, { color: theme.danger }]}>
      {t("share.sendFailed")}
    </Text>
  ) : null;
  if (what)
    return (
      <Sheet visible={visible} onClose={close} title={t(`share.${what}`)} testID="share-sheet">
        {problem}
        <View style={styles.actions}>
          <Button testID="share-save" variant="secondary" title={t(saved === "yes" ? "share.saved" : saved === "failed" ? "share.saveFailed" : "share.save")} onPress={() => void save(what)} />
          <Button testID="share-send" title={t("chat.send")} onPress={send(what)} />
        </View>
      </Sheet>
    );
  return (
    <Sheet visible={visible} onClose={close} title={t("share.title")} testID="share-sheet">
      {problem}
      {lines.length ? (
        <>
          {open ? (
            <Text testID="share-unchecked" style={[type.bodySmall, styles.open, { color: theme.text2 }]}>
              {t("share.unchecked", { count: open })}
            </Text>
          ) : null}
          <SheetItem testID="share-copy" label={t(copied ? "share.copied" : document ? "share.copyForm" : notes ? "share.copyNotes" : "share.copyText")} onPress={() => void copy()} />
          <SheetItem testID="share-text" label={t("share.text")} onPress={take("text")} />
          <SheetItem testID="share-docx" label={t("share.docx")} trailing={tag} onPress={premium("docx")} />
          <SheetItem testID="share-html" label={t("share.html")} trailing={tag} onPress={premium("html")} />
          {paper || document || isDictated(row) ? null : <SheetItem testID="share-srt" label={t("share.srt")} trailing={tag} onPress={premium("srt")} />}
        </>
      ) : null}
      {audio ? <SheetItem testID="share-audio" label={t("share.audio")} onPress={take("audio")} /> : null}
    </Sheet>
  );
}

const warn = (e: unknown) => console.warn("[share]", e);

const styles = StyleSheet.create({
  open: { paddingHorizontal: 12, paddingBottom: 4 },
  actions: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 8, gap: 12 },
});
