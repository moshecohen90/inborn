import { useTranslation } from "react-i18next";
import type { WriterView } from "../../recordings/useWriter";
import { slowWith } from "../../recordings/writer";
import { getVault } from "../../vault/store";
import { Card } from "./Card";
import { DownloadCard } from "./DownloadCard";

/** The model that writes notes and answers: offered once there is a text for it to work on. */
export function WriterCard({ view, title, arriving }: { view: Exclude<WriterView, { kind: "ready" }>; title: string; arriving: string }) {
  const { t } = useTranslation();
  if (view.kind === "none") return <Card testID="writer-card" lines={[t("item.writer.none")]} />;
  return <DownloadCard testID="writer-card" view={view} title={title} offer={slowWith(getVault().model(view.id)?.file) ? `${t("item.writer.offer")} ${t("item.writer.slow")}` : t("item.writer.offer")} arriving={arriving} failed={t("item.writer.failed")} safe={t("item.writer.safe")} />;
}
