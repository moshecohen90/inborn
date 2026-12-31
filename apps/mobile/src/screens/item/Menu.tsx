import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { TRANSLATION_LANGUAGES, isDictated, isPaper, isUntold, reportText, type ChatMessage, type Recording, type RecordingForm, type ReportInput } from "@inborn/core";
import { ReportSheet } from "../../components/chat/ReportSheet";
import { Sheet, SheetItem } from "../../components/chat/Sheet";
import { Button } from "../../components/shell/primitives";
import { NotSaved } from "../../components/shell/NotSaved";
import { RenameField } from "../../components/shell/RenameField";
import { useSaving } from "../../lib/saving";
import { afterSheetClose } from "../../lib/sheetHandover";
import { shareFile } from "../../lib/share";
import { useTheme } from "../../lib/theme";
import { openPaywall } from "../../licence";
import type { RecordingsService, Written } from "../../recordings/service";
import { useAppServices } from "../../services/AppServices";
import { useType } from "../../services/type";

interface Props {
  visible: boolean;
  onClose: () => void;
  service: RecordingsService;
  row: Recording;
  written: Written | null;
  /** The document on screen: writing again and reporting are about it. */
  form: RecordingForm | null;
  /** Whether this phone can write now. */
  writes: boolean;
  onRetake: (origin: "dictation" | "mic") => Promise<void>;
  /** A paper takes one more page; nothing else does. */
  onAddPage?: () => void;
  /** Only a paper has versions. */
  onCompare?: () => void;
}

type Stage = "menu" | "rename" | "language" | "drop" | "delete";

/** The rest of what can be done with an item, one sheet that changes what it asks. */
export function ItemMenu({ visible, onClose, service, row, written, form, writes, onRetake, onAddPage, onCompare }: Props) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const { store } = useAppServices();
  const [stage, setStage] = useState<Stage>("menu");
  const { failed, busy, save, forget } = useSaving();
  const [reported, setReported] = useState<ChatMessage | null>(null);
  const { id, title } = row;
  const made = form ?? (isDictated(row) ? null : (written?.notes ?? null));
  const paper = isPaper(row);
  /* The page itself asks what an opened sound is; nothing is made of it before. */
  const untold = isUntold(row);
  const close = () => {
    onClose();
    setStage("menu");
    forget();
  };
  const act = (run: () => Promise<void>) => () => void save(run, close);
  const renewForm = (f: RecordingForm) => {
    if (service.mayMake(id)) return void save(() => service.askForm(id, f.form), close);
    close();
    afterSheetClose(() => openPaywall("documents"));
  };
  /* The page tells how reading the sound goes, and when it could not be read. */
  const rewrite = (language: string | null) => () => {
    close();
    void service.rewrite(id, language).catch((e: unknown) => console.warn("[item]", e));
  };
  const report = () => {
    if (!made?.modelId) return;
    close();
    const { modelId, createdAt } = made;
    const content = made.items.map((i) => `- ${i.text}`).join("\n");
    afterSheetClose(() => setReported({ id, chatId: id, role: "assistant", content, modelId, createdAt }));
  };
  const saveReport = async (r: ReportInput) => void (await store.library.saveReport(r));
  const emailReport = async (r: ReportInput) => {
    const saved = await store.library.saveReport(r);
    setReported(null);
    afterSheetClose(() => void shareFile({ filename: "inborn-report.txt", mimeType: "text/plain", body: reportText(saved) }, t("report.email")));
  };
  const say = (text: string) => <Text style={[type.body, { color: theme.text2 }]}>{text}</Text>;
  const heading: Record<Stage, string> = { menu: title, rename: t("chats.rename"), language: t("item.menu.language"), drop: t("item.dropForm.title"), delete: t("item.delete.title", { title }) };
  return (
    <>
      <Sheet visible={visible} onClose={close} title={heading[stage]} testID="item-menu">
        {stage === "menu" ? (
          <>
            {onCompare ? (
              <SheetItem
                testID="item-compare"
                label={t("item.menu.compare")}
                onPress={() => {
                  close();
                  afterSheetClose(onCompare);
                }}
              />
            ) : null}
            {onAddPage ? (
              <SheetItem
                testID="item-add-page"
                label={t("item.menu.addPage")}
                onPress={() => {
                  close();
                  afterSheetClose(onAddPage);
                }}
              />
            ) : null}
            <SheetItem testID="item-rename" label={t("chats.rename")} onPress={() => setStage("rename")} />
            {form ? (
              <>
                {writes && form.coveredMs > 0 ? <SheetItem testID="form-renew" disabled={busy} label={t("item.menu.renewForm")} onPress={() => renewForm(form)} /> : null}
                <SheetItem testID="form-drop" label={t("item.menu.dropForm")} onPress={() => setStage("drop")} />
              </>
            ) : writes && !untold && !isDictated(row) && written?.lines.length ? (
              <SheetItem testID="item-renew" disabled={busy} label={t("item.menu.renew")} onPress={act(() => service.renewNotes(id))} />
            ) : null}
            {paper || untold || row.origin === "sample" ? null : isDictated(row) ? (
              <SheetItem testID="item-conversation" disabled={busy} label={t("item.menu.conversation")} onPress={act(() => onRetake("mic"))} />
            ) : (
              <SheetItem testID="item-dictation" disabled={busy} label={t("item.menu.dictation")} onPress={act(() => onRetake("dictation"))} />
            )}
            {row.audio ? <SheetItem testID="item-language" label={t("item.menu.language")} onPress={() => setStage("language")} /> : null}
            {made?.modelId ? <SheetItem testID="item-report" label={t("item.menu.report")} onPress={report} /> : null}
            <SheetItem testID="item-delete" label={t(paper ? "item.menu.deletePaper" : "item.menu.deleteRecording")} danger onPress={() => setStage("delete")} />
          </>
        ) : null}
        {stage === "rename" ? (
          <View style={styles.body}>
            <RenameField testID="item-title" value={title} onCancel={close} onSave={(text) => service.rename(id, text).then(close)} />
          </View>
        ) : null}
        {stage === "language" ? (
          <>
            <View style={styles.body}>{say(t("item.rewrite.body"))}</View>
            <SheetItem testID="language-auto" label={t("item.rewrite.auto")} onPress={rewrite(null)} />
            {TRANSLATION_LANGUAGES.map(({ code, name }) => (
              <SheetItem key={code} testID={`language-${code}`} label={t(`language.${code}`, { defaultValue: name })} onPress={rewrite(code)} />
            ))}
          </>
        ) : null}
        {stage === "drop" && form ? (
          <View style={styles.body}>
            {say(t("item.dropForm.body"))}
            <Button testID="form-drop-go" variant="danger" disabled={busy} title={t("chats.delete")} onPress={act(() => service.dropForm(id, form.form))} />
            <Button variant="link" title={t("chats.cancel")} onPress={close} />
          </View>
        ) : null}
        {stage === "delete" ? (
          <View style={styles.body}>
            {say(t(paper ? "item.delete.bodyPaper" : "item.delete.body"))}
            <Button testID="item-delete-go" variant="danger" disabled={busy} title={t("chats.delete")} onPress={act(() => service.remove(id))} />
            <Button variant="link" title={t("chats.cancel")} onPress={close} />
          </View>
        ) : null}
        <NotSaved shown={failed} />
      </Sheet>
      {reported ? <ReportSheet message={reported} onClose={() => setReported(null)} onSave={saveReport} onEmail={emailReport} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 12, paddingBottom: 8, gap: 12 },
});
