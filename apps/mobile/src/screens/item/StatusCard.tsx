import { Platform } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/shell/primitives";
import { Card } from "./Card";
import { WriterCard } from "./WriterCard";
import type { ItemStatus } from "./status";

/** What is still being done to this item, or what stands in the way. */
export function StatusCard({ status, onRetry, onWrite }: { status: ItemStatus; onRetry: () => void; onWrite: () => void }) {
  const { t } = useTranslation();
  const leave = t(Platform.OS === "ios" ? "item.status.whileOpen" : "item.status.inBackground");
  switch (status.kind) {
    case "transcribing":
      return <Card testID="item-status" title={t("home.meta.writing", { percent: status.percent })} percent={status.percent} lines={[leave]} />;
    case "waiting":
      return <Card testID="item-status" title={t("item.status.waiting")} lines={[t("item.status.waitingBody")]} />;
    case "held":
      return (
        <Card testID="item-status" title={t("item.status.held")} lines={[t("item.status.heldBody")]}>
          <Button testID="item-retry" title={t("vault.retry")} onPress={onRetry} />
        </Card>
      );
    case "silent":
      return <Card testID="item-status" title={t("item.status.silent")} lines={[t("item.status.silentBody")]} />;
    case "writing":
      return <Card testID="item-status" title={t("item.status.writing", { percent: status.percent })} percent={status.percent} lines={[status.slow && t("item.status.slow"), t("item.status.parts"), leave]} />;
    case "next":
      return <Card testID="item-status" title={t("item.status.next")} />;
    case "thick":
      return (
        <Card testID="item-status" title={t("item.status.thick", { count: status.pages })} lines={[t("item.status.thickBody")]}>
          <Button testID="item-write" title={t("item.status.write")} onPress={onWrite} />
        </Card>
      );
    case "writer":
      return <WriterCard view={status.view} title={t("item.writer.title")} arriving={t("item.writer.arriving")} />;
  }
}
