import { useMemo, useState } from "react";
import { Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import Constants from "expo-constants";
import * as Application from "expo-application";
import { MODELS_HOST, daysSince, formatBytes, formatModelBytes, networkAllowlist } from "@inborn/core";
import { Icon, MIN_TOUCH, radius } from "@inborn/ui";
import { useTheme } from "../../services/theme";
import { useAppServices } from "../../services/AppServices";
import { permissionRows } from "../../proof/permissions";
import { deliveryHashChecked, deliveryKey } from "../../proof/deliveryLine";
import { chipLabel } from "../../lib/models";
import { lastWebDelivery } from "../../proof/webDelivery";
import { Screen } from "../../components/shell/Screen";
import { Actions, Button, Mono, MonoLabel, Section } from "../../components/shell/primitives";
import { Sheet } from "../../components/shell/Sheet";
import { font, useType } from "../../services/type";
import { offlineKey } from "../../lib/offlineWording";
import { buildHash, builtOn } from "../../lib/appInfo";
import { deviceNoun } from "../../lib/deviceNoun";

const EXODUS = "https://reports.exodus-privacy.eu.org/en/reports/search/com.inbornapp.mobile/";
/* F51: the "Source code" link went to a private repository and 404'd for every user. There is no published
   bundle hash either, so this section now offers only what it can actually show. docs/legal/verification.md. */

/** S50: what the app does with the reader's work, in plain words first; the readings for an IT or data protection officer are folded away below. */
export function Proof() {
  const type = useType();
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const { meter, networkLog, sealState, delivery } = useAppServices();
  const [logOpen, setLogOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const webDelivery = useMemo(lastWebDelivery, []);
  const platform = Platform.OS === "android" ? "android" : Platform.OS === "ios" ? "ios" : "web";
  const allow = networkAllowlist(platform);
  /* Said only when it is not as it should be; otherwise the page has its name there. */
  const broken = sealState === "unsealed" ? t("proof.unsealed") : sealState === "lan" ? t("proof.lan") : null;
  const version = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? "0.0.1";
  const build = Application.nativeBuildVersion ?? "web";
  const log = networkLog.list();
  const bytes = (n: number) => (meter.measured ? formatBytes(n) : t("storage.durable.state.unknown"));
  const downloaded = delivery?.status === "done" && delivery.source !== "bundled";

  return (
    <Screen header={{ back: true, ...(broken ? { seal: { state: sealState, label: broken } } : { title: t("proof.title") }) }} testID="proof">
      <View testID="proof-readout" style={[styles.readout, { borderColor: theme.border, backgroundColor: theme.surface1 }]}>
        <Text testID="proof-meter" style={[type.heading, { color: theme.text }]}>
          {meter.measured && meter.out === 0 ? t("home.sentNothing") : t("home.sent", { sent: bytes(meter.out) })}
        </Text>
        <Mono color={theme.text2}>{t("proof.sinceInstall", { days: daysSince(meter.since, Date.now()) })}</Mono>
        {meter.kind !== "counter" ? <Text style={[styles.note, { color: theme.text3 }]}>{Platform.OS === "web" ? t("proof.meter.web") : t("proof.meter.ios")}</Text> : null}
      </View>

      <View style={styles.plain}>
        {[t("proof.kept", { device: deviceNoun() }), ...(Platform.OS === "android" ? [t("proof.noInternet")] : Platform.OS === "ios" ? [t("proof.network")] : []), t("proof.noAccount")].map((text) => (
          <Text key={text} style={[type.body, { color: theme.text }]}>
            {text}
          </Text>
        ))}
      </View>

      {/* The airplane invitation lives here, on the page that proves things, with the reason on the same line (F122). */}
      <Section title={t(offlineKey("proof.airplane.title"))}>
        <View style={styles.invite}>
          <Text testID="proof-airplane-why" style={[type.bodySmall, { color: theme.text2 }]}>
            {t(offlineKey("airplane.why"))}
          </Text>
          <Actions>
            <Button testID="proof-airplane" title={t(offlineKey("proof.runAirplane"))} onPress={() => router.push("/proof/airplane")} />
          </Actions>
        </View>
      </Section>

      <Section title={t("proof.verify.title")}>
        <Text style={[type.bodySmall, { color: theme.text2 }]}>
          {Platform.OS === "android" ? t("proof.verify.android") : Platform.OS === "ios" ? t("proof.verify.ios") : t("proof.verify.web")}
        </Text>
      </Section>

      <Pressable testID="proof-details" accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={styles.fold}>
        <View style={styles.foldText}>
          <Text style={[type.body, type.strong, { color: theme.text }]}>{t("proof.details")}</Text>
          <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("proof.details.sub")}</Text>
        </View>
        <Icon name={open ? "chevronDown" : "chevronRight"} size={16} color={theme.text3} />
      </Pressable>

      {open ? (
        <>
          <View style={[styles.readout, { borderColor: theme.border, backgroundColor: theme.surface1 }]}>
            <ReadoutRow label={t("proof.outIn", { out: bytes(meter.out), in: bytes(meter.in) })} value={t("proof.connections", { count: meter.connections })} testID="proof-counts" />
          </View>

          <Section title={t("proof.allowlist")}>
            {allow.length === 0 ? <Line text={t("proof.allowlist.none")} /> : null}
            {Platform.OS === "android" ? <Line text={t("proof.allowlist.play")} /> : null}
            {allow.map((a) => (
              <Line key={a.host} mono={a.host} text={t("proof.allowlist.models")} />
            ))}
          </Section>

          <Section title={t("proof.lastDelivery")}>
            {Platform.OS === "web" ? (
              webDelivery ? (
                <Line mono={`${webDelivery.name.toUpperCase()} · ${formatModelBytes(webDelivery.bytes)}`} text={t(webDelivery.verified ? "proof.delivery.web" : "proof.delivery.webUnverified", { origin: webDelivery.origin })} mark={webDelivery.verified} testID="proof-delivery-web" />
              ) : (
                <Line text={t("proof.delivery.webNone")} testID="proof-delivery-web" />
              )
            ) : (
              <>
                {downloaded && delivery ? (
                  <Line mono={`${chipLabel(t, delivery.id)} · ${formatModelBytes(delivery.totalBytes)}`} text={t(deliveryKey(delivery.source), { host: MODELS_HOST })} mark={deliveryHashChecked(delivery.source)} testID="proof-delivery" />
                ) : null}
                <Line text={t("proof.delivery.builtin")} testID="proof-delivery-builtin" />
              </>
            )}
          </Section>

          <Section title={t("proof.permissions")}>
            {permissionRows(Platform.OS, __DEV__).map((p) => (
              <Line key={p.key} mono={t(`proof.permission.${p.key}`)} text={t(`proof.permissionState.${p.state}`)} testID={`perm-${p.key}`} />
            ))}
          </Section>

          <Section title={t("proof.trackers")}>
            <Line mono="0" text={t("proof.trackers.line")} />
            {Platform.OS === "android" ? <Button title={t("proof.exodus")} variant="link" onPress={() => void Linking.openURL(EXODUS)} /> : null}
          </Section>

          <Section title={t("proof.build")}>
            <Line mono={`${version} (${build}) · ${buildHash()}`} text={t("proof.build.line", { date: builtOn() })} testID="proof-build" />
            <Text testID="proof-source-note" style={[type.bodySmall, { color: theme.text3 }]}>
              {t("proof.build.source")}
            </Text>
          </Section>

          <View style={styles.lines}>
            {Platform.OS === "android" ? <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("proof.verify.adb")}</Text> : null}
            <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("proof.verify.firewall")}</Text>
          </View>

          <Actions style={styles.actions}>
            <Button testID="proof-log" title={t("proof.viewLog")} variant="secondary" onPress={() => setLogOpen(true)} />
          </Actions>
        </>
      ) : null}

      <Sheet visible={logOpen} onClose={() => setLogOpen(false)} title={t("proof.log.title")} testID="network-log">
        {log.length === 0 ? (
          <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("proof.log.empty")}</Text>
        ) : (
          log.map((r, i) => <Mono key={i}>{`${new Date(r.at).toLocaleTimeString(i18n.language)} · ${r.host} · ↑${formatBytes(r.bytesOut)} ↓${formatBytes(r.bytesIn)}`}</Mono>)
        )}
        <Text style={[styles.note, { color: theme.text3 }]}>{t("proof.log.note")}</Text>
      </Sheet>
    </Screen>
  );
}

function ReadoutRow({ label, value, testID }: { label: string; value: string; testID?: string }) {
  const { theme } = useTheme();
  return (
    <View style={styles.row} testID={testID}>
      <MonoLabel color={theme.text}>{label}</MonoLabel>
      <Mono color={theme.text2}>{value}</Mono>
    </View>
  );
}

/** IBM Plex Sans has no U+2713, so the mark is drawn: a literal tick fell back to a symmetric V and read as "sha256 square-root" (QA F254). */
function Line({ mono, text, mark, testID }: { mono?: string; text: string; mark?: boolean; testID?: string }) {
  const type = useType();
  const { theme } = useTheme();
  return (
    <View style={[styles.line, { borderBottomColor: theme.border }]} testID={testID}>
      {mono ? <Mono color={theme.text}>{mono}</Mono> : null}
      <Text style={[type.bodySmall, { color: theme.text2 }]}>
        {text}
        {mark ? <Text>{" "}<Icon name="check" size={12} color={theme.text2} style={styles.tick} /></Text> : null}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  readout: { borderWidth: 1, borderRadius: radius.card, padding: 16, gap: 10 },
  row: { gap: 2 },
  tick: { transform: [{ translateY: 1 }] },
  note: { ...font("sans"), fontSize: 12, lineHeight: 16 },
  line: { paddingVertical: 8, gap: 2, borderBottomWidth: StyleSheet.hairlineWidth },
  actions: { gap: 8, paddingTop: 20 },
  invite: { gap: 10, paddingTop: 4 },
  plain: { gap: 12, paddingTop: 20 },
  lines: { gap: 8, paddingTop: 20 },
  fold: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: MIN_TOUCH, marginTop: 20, paddingVertical: 8 },
  foldText: { flex: 1, gap: 2 },
});
