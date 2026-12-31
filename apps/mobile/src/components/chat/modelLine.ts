import { useTranslation } from "react-i18next";
import { formatModelBytes } from "@inborn/core";
import { useWriter } from "../../recordings/useWriter";
import { userTap } from "../../vault/intent";
import { getVault } from "../../vault/store";
import type { ComposerLine } from "./Composer";

/** Where the model stands, for the line above the field. Null where it takes a card to say: no model suits this phone, or it failed to arrive. */
export function useModelLine(): ComposerLine | null {
  const { t } = useTranslation();
  const writer = useWriter();
  const plain = { id: "chat-waiting", text: t("chat.waiting.plain") };
  switch (writer.kind) {
    case "arriving":
      return { ...plain, tone: "accent", text: t("chat.waiting", { percent: writer.percent }) };
    case "offer":
      return { ...plain, action: { id: "chat-get-model", label: t("item.file.get", { size: formatModelBytes(writer.bytes) }), onPress: () => void getVault().install(writer.id, userTap(writer.bytes)) } };
    case "ready":
    case "checking":
      return { ...plain, tone: "accent" };
    default:
      return null;
  }
}
