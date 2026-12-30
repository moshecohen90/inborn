import { Platform } from "react-native";
import { useTranslation } from "react-i18next";
import { formatModelBytes, type InstallState } from "@inborn/core";
import { Button } from "../../components/shell/primitives";
import { userTap } from "../../vault/intent";
import { installFailureText } from "../../vault/failureText";
import { getVault } from "../../vault/store";
import type { FileView } from "../../recordings/fileView";
import { Card } from "./Card";

interface Props {
  view: FileView;
  title: string;
  /** What the file gives, under the title of the offer. */
  offer: string;
  arriving: string;
  failed: string;
  safe: string;
  onGet?: () => void;
  testID: string;
}

/** A file the page can do without: offered with its size, then where it stands, never in the way of the text. */
export function DownloadCard({ view, title, offer, arriving, failed, safe, onGet, testID }: Props) {
  const { t } = useTranslation();
  const vault = getVault();
  const get = (id: string, bytes: number) => {
    onGet?.();
    void vault.install(id, userTap(bytes));
  };
  switch (view.kind) {
    case "offer":
      return (
        <Card testID={testID} title={title} lines={[offer]}>
          <Button testID={`${testID}-get`} title={t("item.file.get", { size: formatModelBytes(view.bytes) })} onPress={() => get(view.id, view.bytes)} />
        </Card>
      );
    case "arriving": {
      const { id, bytes, wait, percent } = view;
      const [done, total] = [formatModelBytes(view.done), formatModelBytes(view.total)];
      const state = view.paused ? t("vault.state.paused", { done, total }) : wait === "wifi" ? t("vault.state.waitingWifi") : wait === "ok" ? t("vault.state.needsConfirmation") : wait === "network" ? t("vault.state.waitingNetwork") : t("vault.state.delivering", { percent, done, total });
      return (
        <Card testID={testID} title={title} percent={percent} lines={[arriving, state]}>
          {wait === "wifi" || wait === "ok" || view.paused ? <Button testID={`${testID}-now`} title={t(view.paused ? "vault.resume" : "item.file.now")} onPress={() => void vault.resume(id, userTap(bytes))} /> : null}
          <Button variant="link" title={t("vault.cancel")} onPress={() => void vault.cancel(id)} />
        </Card>
      );
    }
    case "checking":
      return <Card testID={testID} title={title} lines={[arriving, t("vault.state.verifying")]} />;
    case "failed":
      return (
        <Card testID={testID} title={failed} lines={[reason(t, view.state), safe]}>
          {retryable(view.state) ? <Button testID={`${testID}-retry`} title={t("vault.retry")} onPress={() => get(view.id, view.bytes)} /> : null}
        </Card>
      );
  }
}

type T = (key: string, options?: Record<string, unknown>) => string;

const retryable = (s: InstallState) => !(s.kind === "failed" && s.error === "no-delivery");

function reason(t: T, s: InstallState): string {
  if (s.kind === "needs-space") return t("vault.state.needsSpace", { size: formatModelBytes(s.requiredBytes - s.freeBytes) });
  if (s.kind === "failed") return s.error === "no-delivery" && Platform.OS === "android" ? t("item.file.noPlay") : installFailureText(t, s.error, Platform.OS);
  return t("vault.error.verify");
}
