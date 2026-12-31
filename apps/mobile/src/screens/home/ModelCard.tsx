import { Platform, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import { formatModelBytes } from "@inborn/core";
import { deviceNoun } from "../../lib/deviceNoun";
import type { WriterView } from "../../recordings/useWriter";
import { Card } from "../item/Card";
import { DownloadCard, FileRing } from "../item/DownloadCard";

interface Props {
  writer: WriterView;
  /** `opening`: the screen's own button fetches it. `home`: the card has the button and nothing to stop it with. */
  place: "opening" | "home";
  testID: string;
}

/** Where the AI stands on this phone, on the screens that need no recording or paper to show it. */
export function ModelCard({ writer, place, testID }: Props) {
  const { t } = useTranslation();
  const opening = place === "opening";
  const ring = opening ? 40 : 32;
  const device = deviceNoun();
  if (writer.kind === "none") return null;
  if (writer.kind === "ready") return <Card testID={testID} title={t("model.here", { device })} lines={[t("model.here.sub")]} lead={<FileRing view="ready" size={ring} />} style={styles.beside} />;
  const ios = Platform.OS === "ios";
  return (
    <DownloadCard
      testID={testID}
      view={writer}
      title={writer.kind === "offer" ? t(opening ? "model.comes" : "model.absent", { device }) : t("model.coming")}
      offer={t(ios ? "model.once.server" : "model.once", { size: formatModelBytes(writer.kind === "checking" ? 0 : writer.bytes) })}
      arriving={t(ios ? "model.background.ios" : "model.background")}
      failed={t("model.failed")}
      safe={t("model.meanwhile")}
      lead={ring}
      get={opening ? "none" : "secondary"}
      cancel={opening}
      small={!opening}
    />
  );
}

const styles = StyleSheet.create({ beside: { paddingVertical: 14, paddingHorizontal: 14, gap: 12 } });
