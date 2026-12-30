import { Platform } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/shell/primitives";
import { Card } from "./Card";
import { WriterCard } from "./WriterCard";
import type { ItemStatus } from "./status";

/** What is still being done to this item, or what stands in the way. */
export function StatusCard({ status, stopping, onRetry, onWrite, onStop }: { status: ItemStatus; stopping: boolean; onRetry: () => void; onWrite: () => void; onStop: () => void }) {
  const { t } = useTranslation();
  /* The model ends the step it is in before it stops, up to a minute on an old phone. */
  const stop = <Button testID="item-stop" variant="link" title={t("recorder.stop")} disabled={stopping} onPress={onStop} />;
  const leave = t(Platform.OS === "ios" ? "item.status.whileOpen" : "item.status.inBackground");
  switch (status.kind) {
    case "transcribing":
      return <Card testID="item-status" title={t("home.meta.writing", { percent: status.percent })} percent={status.percent} lines={[leave]}>{stop}</Card>;
    case "rereading":
      return <Card testID="item-status" title={t("home.meta.writing", { percent: 0 })} percent={0} lines={[leave]} />;
    case "waiting":
      return <Card testID="item-status" title={t("item.status.waiting")} lines={[t("item.status.waitingBody")]} />;
    case "held":
    case "stopped":
      return (
        <Card testID="item-status" title={t("item.status.held")} lines={[t("item.status.heldBody")]}>
          <Button testID="item-retry" title={status.kind === "held" ? t("vault.retry") : t("recorder.resume")} onPress={onRetry} />
        </Card>
      );
    case "silent":
      return <Card testID="item-status" title={t("item.status.silent")} lines={[t("item.status.silentBody")]} />;
    case "writing":
      return <Card testID="item-status" title={t("item.status.writing", { percent: status.percent })} percent={status.percent} lines={[status.slow && t("item.status.slow"), t("item.status.parts"), leave]}>{stop}</Card>;
    case "form":
      return <Card testID="item-status" title={t("item.status.form", { form: t(`form.${status.form}`), percent: status.percent })} percent={status.percent} lines={[status.slow && t("item.status.slow"), leave]}>{stop}</Card>;
    case "formNext":
      return <Card testID="item-status" title={t(`form.${status.form}`)} lines={[t("item.status.waiting")]} />;
    case "next":
      return <Card testID="item-status" title={t("item.status.next")} />;
    case "thick":
      return (
        <Card testID="item-status" title={t("item.status.thick", { count: status.pages })} lines={[t("item.status.thickBody")]}>
          <Button testID="item-write" title={t("item.status.write")} onPress={onWrite} />
        </Card>
      );
    case "slow":
      return (
        <Card testID="item-status" title={t("item.writer.title")} lines={[t("item.writer.slow"), leave]}>
          <Button testID="item-write" title={t("item.status.write")} onPress={onWrite} />
        </Card>
      );
    case "writer":
      return <WriterCard view={status.view} title={status.form ? t(`form.${status.form}`) : t("item.writer.title")} arriving={t(status.form ? "item.writer.formArriving" : "item.writer.arriving")} />;
  }
}
