import { useEffect, useMemo, useState } from "react";
import { Linking, PermissionsAndroid, type Permission, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Constants from "expo-constants";
import * as Application from "expo-application";
import { type ChatStore, MODELS_HOST, daysSince, formatBytes, formatModelBytes, networkAllowlist } from "@inborn/core";
import { Icon, radius } from "@inborn/ui";
import { useTheme } from "../../services/theme";
import { useAppServices } from "../../services/AppServices";
import { permissionRows } from "../../proof/permissions";
import { deliveryHashChecked, deliveryKey } from "../../proof/deliveryLine";
import { lastLeak, type Leak } from "../../proof/lastLeak";
import { chipLabel } from "../../lib/models";
import { lastWebDelivery } from "../../proof/webDelivery";
import { ProofRing } from "../../components/ProofRing";
import { ProofRows } from "../../components/ProofRows";
import { useWriter } from "../../recordings/useWriter";
import { Screen } from "../../components/shell/Screen";
import { Actions, Button, Mono, MonoLabel, Section } from "../../components/shell/primitives";
import { Sheet } from "../../components/shell/Sheet";
import { font, useType } from "../../services/type";
import { buildHash, builtOn } from "../../lib/appInfo";
import { deviceClass } from "../../device/signals";
import { deviceNoun } from "../../lib/deviceNoun";

const EXODUS = "https://reports.exodus-privacy.eu.org/en/reports/search/com.inbornapp.mobile/";
/* Named in proof.build.source as text: no hash of the installed file is published, so the commit is not proof of it. docs/legal/verification.md. */

/** S50: the live count, three ways to check it that do not go through our word, and what can leave. The readings for an IT or data protection officer are folded away below. */
export function Proof() {
  const type = useType();
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const { meter, reading, networkLog, sealState, delivery, store } = useAppServices();
  const writer = useWriter();
  const [logOpen, setLogOpen] = useState(false);
  const [internet, setInternet] = useState<boolean | null>(null);
  useEffect(() => {
    if (Platform.OS === "android") void PermissionsAndroid.check("android.permission.INTERNET" as Permission).then(setInternet, () => undefined);
  }, []);
  const [open, setOpen] = useState(false);
  const webDelivery = useMemo(lastWebDelivery, []);
  const platform = Platform.OS === "android" ? "android" : Platform.OS === "ios" ? "ios" : "web";
  const device = deviceNoun();
  const inBrowser = deviceClass() === "browser";
  const allow = networkAllowlist(platform !== "web" ? platform : inBrowser ? "web" : "desktop");
  /* Said only when it is not as it should be; otherwise the page has its name there. */
  const broken = sealState === "unsealed" ? t("proof.unsealed") : sealState === "lan" ? t("proof.lan") : null;
  const version = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? "0.0.1";
  const build = Application.nativeBuildVersion ?? "web";
  const log = networkLog.list();
  const counted = meter.kind === "counter" && meter.measured;
  const leak = useLeak(store, counted && meter.out > 0);
  const downloaded = delivery?.status === "done" && delivery.source !== "bundled";
  const time = (at: number) => new Date(at).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const cells: [string, string, boolean][] = [
    ["proof.out", formatBytes(meter.out), meter.out === 0],
    ["proof.in", formatBytes(meter.in), meter.in === 0],
    ["proof.connections.label", String(meter.connections), meter.connections === 0],
  ];

  return (
    <Screen header={{ back: true, ...(broken ? { seal: { state: sealState, label: broken } } : {}) }} testID="proof">
      <View style={styles.page}>
        <Text accessibilityRole="header" style={[type.title, { color: theme.text }]}>
          {t("proof.title")}
        </Text>

        <View testID="proof-readout" style={[styles.card, { borderColor: theme.border, backgroundColor: theme.surface1 }]}>
          <ProofRing size={132} reading={reading} />
          {counted ? (
            <>
              <View testID="proof-counts" style={[styles.cells, { borderTopColor: theme.border }]}>
                {cells.map(([key, value, zero], i) => (
                  <View key={key} accessible accessibilityLabel={`${t(key)}: ${value}`} style={[styles.cell, i ? { borderStartWidth: StyleSheet.hairlineWidth, borderStartColor: theme.border } : null]}>
                    <MonoLabel color={theme.text2}>{t(key)}</MonoLabel>
                    <Text style={[type.heading, styles.count, { color: zero ? theme.sealed : key === "proof.out" ? theme.danger : theme.text }]}>{value}</Text>
                  </View>
                ))}
              </View>
              <Text style={[type.bodySmall, styles.centre, { color: theme.text2 }]}>{t("proof.sinceInstall", { days: daysSince(meter.since, Date.now()) })}</Text>
              {meter.out === 0 ? <Text style={[type.bodySmall, styles.centre, { color: theme.text2 }]}>{t("proof.everyAnswer")}</Text> : null}
            </>
          ) : null}
          {counted && meter.out > 0 ? (
            <Told testID="proof-not-zero" title={t("proof.notZero")} color={theme.danger} line={leak ? t("proof.notZero.when", { when: time(leak.at), sent: formatBytes(leak.sent) }) : null} />
          ) : null}
          {reading.asked && !counted ? <Told testID="proof-asked" title={t("proof.asked")} line={`${time(reading.asked.at)} · ${reading.asked.host}`} /> : null}
        </View>

        <View style={styles.block}>
          <Text accessibilityRole="header" style={[type.heading, { color: theme.text }]}>
            {t("proof.check.heading")}
          </Text>
          <ProofRows modelHere={writer.kind === "ready"} />
        </View>

        <View testID="proof-leaves" style={styles.block}>
          <Text accessibilityRole="header" style={[type.heading, { color: theme.text }]}>
            {t("proof.leaves")}
          </Text>
          <Text style={[type.bodySmall, { color: theme.text2 }]}>{t(`proof.leaves.${platform !== "web" ? platform : inBrowser ? "browser" : "computer"}`)}</Text>
        </View>

        <Pressable testID="proof-details" accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={[styles.fold, { borderColor: theme.border, backgroundColor: theme.surface1 }]}>
          <View style={styles.foldText}>
            <Text style={[type.body, type.strong, { color: theme.text }]}>{t("proof.details")}</Text>
            <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("proof.details.sub")}</Text>
          </View>
          <Icon name={open ? "chevronDown" : "chevronRight"} size={18} color={theme.text3} />
        </Pressable>
      </View>

      {open ? (
        <>
          <View style={styles.lines}>
            {[t("proof.kept", { device }), ...(platform === "android" ? [t("proof.noInternet")] : platform === "ios" ? [t("proof.network"), t("proof.meter.ios")] : inBrowser ? [t("proof.meter.web")] : []), t("proof.noAccount")].map((text) => (
              <Text key={text} style={[type.bodySmall, { color: theme.text }]}>
                {text}
              </Text>
            ))}
          </View>

          <Section title={t("proof.allowlist")}>
            {allow.length === 0 ? <Line text={t("proof.allowlist.none")} /> : null}
            {Platform.OS === "android" ? <Line text={t("proof.allowlist.play")} /> : null}
            {allow.map((a) => (
              <Line key={a.host} mono={a.host} text={t(`proof.allowlist.${a.use}`)} />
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
            {permissionRows(Platform.OS, internet).map((p) => (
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

          <Section title={t("proof.verify.title")}>
            <View style={styles.checks}>
              {[...(platform === "android" ? ["proof.verify.android", "proof.verify.adb"] : platform === "ios" ? ["proof.verify.ios"] : inBrowser ? ["proof.verify.web"] : []), "proof.verify.firewall"].map((key) => (
                <Text key={key} style={[type.bodySmall, { color: theme.text2 }]}>
                  {t(key)}
                </Text>
              ))}
            </View>
          </Section>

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

/** One thing the count needs said about it, over a hairline. */
function Told({ title, line, color, testID }: { title: string; line: string | null; color?: string; testID: string }) {
  const type = useType();
  const { theme } = useTheme();
  return (
    <View testID={testID} style={[styles.told, { borderTopColor: theme.border }]}>
      <Text style={[type.bodySmall, type.strong, { color: color ?? theme.text }]}>{title}</Text>
      {line ? <Mono color={theme.text2}>{line}</Mono> : null}
    </View>
  );
}

/** The newest answer that something was sent during. Looked for only when the count is not nothing. */
function useLeak(store: Pick<ChatStore, "listChats" | "listMessages">, on: boolean): Leak | null {
  const [leak, setLeak] = useState<Leak | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    void lastLeak(store).then((found) => live && setLeak(found), () => undefined);
    return () => void (live = false);
  }, [store, on]);
  return leak;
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
  page: { gap: 16, paddingTop: 8, paddingBottom: 8 },
  card: { borderWidth: 1, borderRadius: radius.card, paddingTop: 20, paddingBottom: 14, paddingHorizontal: 14, gap: 8 },
  cells: { flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth, marginTop: 8 },
  cell: { flex: 1, alignItems: "center", gap: 2, paddingVertical: 10, paddingHorizontal: 4 },
  count: { fontVariant: ["tabular-nums"], textAlign: "center" },
  centre: { textAlign: "center" },
  told: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, marginTop: 4, gap: 2 },
  block: { gap: 8 },
  tick: { transform: [{ translateY: 1 }] },
  note: { ...font("sans"), fontSize: 12, lineHeight: 16 },
  line: { paddingVertical: 8, gap: 2, borderBottomWidth: StyleSheet.hairlineWidth },
  actions: { gap: 8, paddingTop: 20 },
  lines: { gap: 8, paddingTop: 8 },
  checks: { gap: 8, paddingTop: 4 },
  fold: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, borderWidth: 1, borderRadius: radius.card, paddingVertical: 10, paddingHorizontal: 14 },
  foldText: { flex: 1, gap: 2 },
});
