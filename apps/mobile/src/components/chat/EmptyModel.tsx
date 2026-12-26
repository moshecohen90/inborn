import { useTranslation } from "react-i18next";
import { useWriter } from "../../recordings/useWriter";
import { WriterCard } from "../../screens/item/WriterCard";
import { GetModel, type EmptyModelProps } from "./GetModel";

/** What the empty chat shows while no model is on this phone. The browser's version is EmptyModel.web.tsx. */
export function EmptyModel({ onGet }: EmptyModelProps) {
  const { t } = useTranslation();
  const writer = useWriter();
  return writer.kind === "ready" ? <GetModel onGet={onGet} /> : <WriterCard view={writer} title={t("ask.writer")} arriving={t("ask.arriving")} />;
}
