import { Platform } from "react-native";
import { useTranslation } from "react-i18next";
import { exportChat, paywallFor, type Chat, type ChatStore, type ExportFile, type ExportFormat, type PaywallReason } from "@inborn/core";
import { shareFile } from "../../lib/share";
import { modelNames } from "../../lib/models";
import { useEntitlement } from "../../licence";
import { ProTag, Sheet, SheetItem } from "../../components/chat/Sheet";
import { afterSheetClose } from "../Chat";

interface Props {
  chat: Chat | null;
  onClose: () => void;
  store: ChatStore;
  /** "Export all" is a §12.3 value moment: Free lands on the paywall. */
  onUnlock?: (reason: PaywallReason) => void;
  /** Called with a one-line confirmation once a browser download has started (F398). */
  onExported?: (line: string) => void;
}

const FORMATS: ExportFormat[] = ["markdown", "text", "json"];

/** Single-chat export through the system share sheet (§7.1), plus every saved chat at once (Pro). */
export function ExportSheet({ chat, onClose, store, onUnlock, onExported }: Props) {
  const { t } = useTranslation();
  const { tier } = useEntitlement();
  const allLocked = paywallFor(tier, { kind: "feature", feature: "exportAll" });
  /* A browser download has no share sheet to show it happened; native share sheets are their own confirmation. */
  const deliver = (file: ExportFile, dialogTitle: string) =>
    afterSheetClose(() =>
      void shareFile(file, dialogTitle).then((ok) => {
        if (ok && Platform.OS === "web") onExported?.(t("export.downloaded", { file: file.filename }));
      }),
    );
  const run = async (format: ExportFormat) => {
    if (!chat) return;
    const messages = await store.listMessages(chat.id);
    const file = exportChat(chat, messages, format, { modelNames: modelNames(), reasoning: false });
    onClose();
    deliver(file, t("export.dialog", { title: chat.title || t("newChat.title") }));
  };
  const runAll = async () => {
    if (allLocked) {
      onClose();
      afterSheetClose(() => onUnlock?.("exportAll"));
      return;
    }
    const chats = await store.listChats();
    const parts: string[] = [];
    for (const c of chats) parts.push(exportChat(c, await store.listMessages(c.id), "markdown", { modelNames: modelNames(), reasoning: false }).body);
    onClose();
    deliver({ filename: "inborn-chats.md", mimeType: "text/markdown", body: parts.join("\n\n---\n\n") }, t("export.allDialog"));
  };
  return (
    <Sheet visible={chat !== null} onClose={onClose} title={t("export.title")} testID="export-sheet" scroll={false}>
      {FORMATS.map((f) => (
        <SheetItem key={f} testID={`export-${f}`} label={t(`export.${f}`)} hint={t(`export.${f}Hint`)} onPress={() => void run(f)} />
      ))}
      <SheetItem testID="export-all" label={t("export.all")} hint={t("export.allHint")} onPress={() => void runAll()} trailing={allLocked ? <ProTag onPress={() => void runAll()} /> : undefined} />
    </Sheet>
  );
}
