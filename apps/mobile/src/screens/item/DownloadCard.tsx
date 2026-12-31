import { Platform, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import { formatModelBytes, type InstallState } from "@inborn/core";
import { Button } from "../../components/shell/primitives";
import { userTap } from "../../vault/intent";
import { installFailureText } from "../../vault/failureText";
import { getVault } from "../../vault/store";
import type { FileView } from "../../recordings/fileView";
import { Seal } from "../../components/Seal";
import { Card } from "./Card";

interface Props {
  view: FileView;
  title: string;
  /** What the file gives, under the title of the offer. */
  offer: string;
  arriving?: string;
  failed: string;
  safe: string;
  onGet?: () => void;
  /** The seal at the start, this wide, filling as the file arrives. Without it the card draws a bar. */
  lead?: number;
  /** "none" when the screen itself has the button that fetches the file. */
  get?: "cta" | "secondary" | "none";
  cancel?: boolean;
  /** Among other things on a page: a smaller title and less air. */
  small?: boolean;
  testID: string;
}

/** The seal beside a file: dots before it is here, filling while it arrives. */
export function FileRing({ view, size }: { view: FileView | "ready"; size: number }) {
  const progress = view === "ready" || view.kind === "offer" || view.kind === "failed" ? 0 : view.kind === "checking" ? 1 : view.percent / 100;
  return <Seal size={size} label="" state={view === "ready" ? "sealed" : "loading"} progress={progress} haptics={false} />;
}

/** A file the page can do without: offered with its size, then where it stands, never in the way of the text. */
export function DownloadCard({ view, title, offer, arriving, failed, safe, onGet, lead: ring, get: offerButton = "cta", cancel = true, small, testID }: Props) {
  const { t } = useTranslation();
  const vault = getVault();
  const lead = ring ? <FileRing view={view} size={ring} /> : undefined;
  const style = ring ? [styles.beside, small ? styles.small : null] : undefined;
  const get = (id: string, bytes: number) => {
    onGet?.();
    void vault.install(id, userTap(bytes));
  };
  switch (view.kind) {
    case "offer":
      return (
        <Card testID={testID} small={small} title={title} lines={[offer]} lead={lead} style={style}>
          {offerButton === "none" ? null : <Button testID={`${testID}-get`} variant={offerButton} title={t("item.file.get", { size: formatModelBytes(view.bytes) })} onPress={() => get(view.id, view.bytes)} />}
        </Card>
      );
    case "arriving": {
      const { id, bytes, wait, percent } = view;
      const [done, total] = [formatModelBytes(view.done), formatModelBytes(view.total)];
      const state = view.paused ? t("vault.state.paused", { done, total }) : wait === "wifi" ? t("vault.state.waitingWifi") : wait === "ok" ? t("vault.state.needsConfirmation") : wait === "network" ? t("vault.state.waitingNetwork") : t("vault.state.delivering", { percent, done, total });
      const stop = <Button variant="link" title={t("vault.cancel")} onPress={() => void vault.cancel(id)} />;
      return (
        <Card testID={testID} small={small} title={title} {...(ring ? { lead, progress: state, lines: [arriving], end: cancel ? stop : null } : { percent, lines: [arriving, state] })} style={style}>
          {wait === "wifi" || wait === "ok" || view.paused ? <Button testID={`${testID}-now`} title={t(view.paused ? "vault.resume" : "item.file.now")} onPress={() => void vault.resume(id, userTap(bytes))} /> : null}
          {ring || !cancel ? null : stop}
        </Card>
      );
    }
    case "checking":
      return <Card testID={testID} small={small} title={title} {...(ring ? { lead, progress: t("vault.state.verifying") } : { lines: [arriving, t("vault.state.verifying")] })} style={style} />;
    case "failed":
      return (
        <Card testID={testID} small={small} title={failed} lines={[reason(t, view.state), safe]} lead={lead} style={style}>
          {retryable(view.state) ? <Button testID={`${testID}-retry`} title={t("vault.retry")} onPress={() => get(view.id, view.bytes)} /> : null}
        </Card>
      );
  }
}

const styles = StyleSheet.create({ beside: { paddingVertical: 14, paddingHorizontal: 14, gap: 12 }, small: { paddingVertical: 12 } });

type T = (key: string, options?: Record<string, unknown>) => string;

const retryable = (s: InstallState) => !(s.kind === "failed" && s.error === "no-delivery");

function reason(t: T, s: InstallState): string {
  if (s.kind === "needs-space") return t("vault.state.needsSpace", { size: formatModelBytes(s.requiredBytes - s.freeBytes) });
  if (s.kind === "failed") return s.error === "no-delivery" && Platform.OS === "android" ? t("item.file.noPlay") : installFailureText(t, s.error, Platform.OS);
  return t("vault.error.verify");
}
