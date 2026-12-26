import { Linking, Text } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/shell/primitives";
import { Sheet } from "../../components/shell/Sheet";
import { afterSheetClose } from "../../lib/sheetHandover";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";
import type { RecordFlow } from "./useRecord";

/** The one sheet between the tap and the recording: the people in the room, the microphone, the space. */
export function RecordSheet({ flow, visible, onOpenFile }: { flow: RecordFlow; visible: boolean; onOpenFile?: () => void }) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const router = useRouter();
  const { stage, close } = flow;
  const leave = (go: () => void) => () => {
    close();
    go();
  };
  const body = (key: string) => <Text style={[type.body, { color: theme.text2 }]}>{t(key)}</Text>;
  const title = !stage ? "" : stage.kind === "space" ? t("record.space.title", { count: stage.minutes }) : t(`record.${stage.kind}.title`);
  return (
    <Sheet visible={visible && stage !== null} onClose={close} title={title} testID="record-sheet">
      {stage?.kind === "consent" ? (
        <>
          {body("record.consent.body")}
          <Button testID="record-told" title={t("record.consent.go")} onPress={flow.told} />
          <Button variant="link" title={t("chats.cancel")} onPress={close} />
        </>
      ) : null}
      {stage?.kind === "denied" ? (
        <>
          {body("record.denied.body")}
          <Button testID="record-settings" title={t("record.denied.go")} onPress={leave(() => void Linking.openSettings())} />
          {onOpenFile ? <Button variant="secondary" title={t("home.openFile")} onPress={leave(() => afterSheetClose(onOpenFile))} /> : null}
        </>
      ) : null}
      {stage?.kind === "space" ? (
        <>
          {body("record.space.body")}
          <Button testID="record-anyway" title={t("record.space.go")} onPress={flow.anyway} />
          <Button variant="secondary" title={t("record.space.free")} onPress={leave(() => router.push("/settings/storage"))} />
        </>
      ) : null}
      {stage?.kind === "full" ? (
        <>
          {body("record.full.body")}
          <Button title={t("record.space.free")} onPress={leave(() => router.push("/settings/storage"))} />
        </>
      ) : null}
      {stage?.kind === "noSound" || stage?.kind === "unreadable" ? (
        <>
          {body(`record.${stage.kind}.body`)}
          <Button title={t("a11y.close")} onPress={close} />
        </>
      ) : null}
      {stage?.kind === "failed" ? (
        <>
          {body("record.failed.body")}
          <Button title={t("vault.retry")} onPress={flow.retry} />
        </>
      ) : null}
    </Sheet>
  );
}
