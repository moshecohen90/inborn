import { ActivityIndicator, Linking, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/shell/primitives";
import { Sheet } from "../../components/shell/Sheet";
import { useTheme } from "../../lib/theme";
import { useType } from "../../services/type";
import type { PaperFlow } from "./usePaper";

/** One page after the other: what was read is shown before the next one, so a blurred page is seen while the paper is still in the hand. */
export function PaperSheet({ flow, visible }: { flow: PaperFlow; visible: boolean }) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const { stage, close, scan, discard } = flow;
  const title = !stage
    ? ""
    : stage.kind === "reading"
      ? t("scan.reading", { page: stage.page })
      : stage.kind === "read"
        ? t("scan.read", { count: stage.pages })
        : stage.kind === "blank"
          ? t("scan.blank.title")
          : stage.kind === "denied"
            ? t("scan.denied.title")
            : stage.kind === "unsaved"
              ? t("share.saveFailed")
              : t("scan.failed.title");
  const body = (text: string, lines?: number) => (
    <Text numberOfLines={lines} style={[type.body, { color: theme.text2 }]}>
      {text}
    </Text>
  );
  return (
    <Sheet visible={visible && stage !== null} onClose={close} title={title} testID="scan-sheet">
      {stage?.kind === "reading" ? (
        <View style={styles.reading}>
          <ActivityIndicator color={theme.text2} />
        </View>
      ) : null}
      {stage?.kind === "read" ? (
        <>
          {body(stage.preview, 4)}
          <Button testID="scan-done" title={t("airplane.done")} onPress={close} />
          <Button testID="scan-next" variant="secondary" title={t("scan.next")} onPress={scan} />
        </>
      ) : null}
      {stage?.kind === "unsaved" ? (
        <>
          {body(t("scan.read", { count: stage.pages }))}
          <Button testID="scan-save-again" title={t("vault.retry")} onPress={close} />
          <Button testID="scan-discard" variant="link" title={t("chats.delete")} onPress={discard} />
        </>
      ) : null}
      {stage?.kind === "blank" ? (
        <>
          {body(t("scan.blank.body"))}
          <Button testID="scan-again" title={t("vault.retry")} onPress={scan} />
          {stage.pages ? <Button variant="secondary" title={t("airplane.done")} onPress={close} /> : null}
        </>
      ) : null}
      {stage?.kind === "denied" ? (
        <>
          {body(t("chat.image.permission"))}
          <Button testID="scan-settings" title={t("record.denied.go")} onPress={() => void Linking.openSettings()} />
        </>
      ) : null}
      {stage?.kind === "failed" || stage?.kind === "blankFile" || stage?.kind === "error" ? (
        <>
          {body(stage.kind === "error" ? t(`documents.error.${stage.reason}`) : t(stage.kind === "failed" ? "scan.failed.body" : "scan.blankFile"))}
          <Button testID="scan-close" title={t("a11y.close")} onPress={close} />
        </>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  reading: { minHeight: 88, alignItems: "center", justifyContent: "center" },
});
