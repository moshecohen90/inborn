import { useEffect, useRef } from "react";
import { PermissionsAndroid, Platform, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { clock, formOf, writtenLimit } from "@inborn/core";
import { Button } from "../../components/shell/primitives";
import { Screen } from "../../components/shell/Screen";
import { useTheme } from "../../lib/theme";
import { useRecordings } from "../../recordings";
import { useItem } from "../../recordings/useItem";
import { useLevel } from "../../recordings/useLevel";
import { useType } from "../../services/type";
import { formOutline } from "../item/FormsSheet";

const LAST_LINES = 3;

/** While it records: that it does, for how long, and that the phone may go in a pocket. */
export function RecordingScreen() {
  const router = useRouter();
  const { state } = useRecordings();
  const live = state?.live ?? null;
  const last = useRef<string | null>(null);
  if (live) last.current = live.id;
  const over = !live;
  useEffect(() => {
    if (!over) return;
    if (last.current) router.replace({ pathname: "/item/[id]", params: { id: last.current } });
    else router.replace("/");
  }, [over, router]);
  return live ? <Live id={live.id} paused={live.paused} silenced={live.silenced} /> : null;
}

function Live({ id, paused, silenced }: { id: string; paused: boolean; silenced: boolean }) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const { service, state, row, written } = useItem(id);
  const { ms, levels } = useLevel();
  /* The first long one is written up whole, so the half hour is not announced before it has been given. */
  const free = !!service && !!state?.gift && writtenLimit(service.tierOf(id)) !== null;
  const first = state?.recordings.filter((r) => r.origin === "mic" || r.origin === "dictation").length === 1;
  const lines = written?.lines.slice(-LAST_LINES) ?? [];
  const form = row?.formDue ? formOf(row.formDue) : null;

  const stop = async () => {
    await service?.stop();
    /* Asked once there is something worth a notification: the writing goes on after the app is left. */
    if (first && Platform.OS === "android" && Number(Platform.Version) >= 33) void PermissionsAndroid.request("android.permission.POST_NOTIFICATIONS");
  };

  return (
    <Screen
      testID="recording"
      header={{}}
      footer={
        <View style={styles.actions}>
          <Button testID="recording-pause" variant="secondary" title={t(paused ? "recorder.resume" : "recorder.pause")} onPress={() => (paused ? service?.resume() : service?.pause())} style={styles.action} />
          <Button testID="recording-stop" title={t("recorder.stop")} onPress={() => void stop()} style={styles.action} />
        </View>
      }
    >
      <View style={styles.body}>
        {row?.origin === "mic" ? <Text style={[type.bodySmall, styles.centred, { color: theme.text2 }]}>{t("record.reminder")}</Text> : null}
        {/* What the document has room for, to speak along; nothing here is asked for or missed. */}
        {form ? (
          <View testID="recording-form" style={styles.form}>
            <Text style={[type.bodySmall, type.strong, styles.centred, { color: theme.text }]}>{t(`form.${form.id}`)}</Text>
            <Text style={[type.bodySmall, styles.centred, { color: theme.text2 }]}>{formOutline(t, form)}</Text>
          </View>
        ) : null}
        <View accessibilityLiveRegion="polite" style={styles.status}>
          <View style={[styles.dot, { backgroundColor: paused ? theme.text3 : theme.danger }]} />
          <Text style={[type.heading, { color: theme.text }]}>{t(paused ? "recorder.paused" : "recorder.recording")}</Text>
        </View>
        <Text testID="recording-time" style={[type.mono, styles.time, { color: theme.text }]}>
          {clock(ms)}
        </Text>
        <Levels levels={levels} color={paused ? theme.text3 : theme.text} />
        <Text style={[type.body, styles.centred, { color: silenced ? theme.danger : theme.text2 }]}>{t(silenced ? "record.silenced" : "record.lock")}</Text>
        {lines.length ? (
          <View style={[styles.lines, { borderTopColor: theme.border }]}>
            {lines.map((l) => (
              <Text key={l.no} style={[type.body, { color: theme.text2 }]}>
                {l.text}
              </Text>
            ))}
          </View>
        ) : null}
        {free ? <Text style={[type.bodySmall, styles.centred, { color: theme.text3 }]}>{t("record.free")}</Text> : null}
      </View>
    </Screen>
  );
}

const HEIGHT = 56;

function Levels({ levels, color }: { levels: readonly number[]; color: string }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.levels}>
      {levels.map((l, i) => (
        <View key={i} style={{ width: 3, height: Math.max(3, l * HEIGHT), borderRadius: 2, backgroundColor: color }} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { alignItems: "center", gap: 20, paddingTop: 24 },
  centred: { textAlign: "center" },
  form: { gap: 2 },
  status: { flexDirection: "row", alignItems: "center", gap: 10 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  time: { fontSize: 48, lineHeight: 56 },
  levels: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 3, height: HEIGHT, width: "100%", maxWidth: 288, overflow: "hidden" },
  lines: { alignSelf: "stretch", gap: 8, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth },
  actions: { flexDirection: "row", gap: 12 },
  action: { flex: 1 },
});
