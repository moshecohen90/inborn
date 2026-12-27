import { useState } from "react";
import { DevSettings, I18nManager, Platform, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { LOCK_TIMEOUTS } from "@inborn/core";
import { LOCALE_NAMES, biometricLabel } from "@inborn/i18n";
import type { ThemeMode } from "@inborn/ui";
import { useTheme } from "../../services/theme";
import { useAppServices } from "../../services/AppServices";
import { canBlockScreenshots, hidesInRecents } from "../../../modules/secure-screen";
import { setDeviceStateForPreview } from "../../device/useDeviceState";
import { idleDeviceState } from "../../device/types";
import { Screen } from "../../components/shell/Screen";
import { openPaywall, useEntitlement, useLicenceState } from "../../licence";
import { Row, Section, Segmented } from "../../components/shell/primitives";
import { PasscodeSheet } from "../../lock/PasscodeSheet";
import { WipeSheet } from "./WipeSheet";
import { WordsSheet } from "./WordsSheet";
import { useRecordings } from "../../recordings/current";
import { securityRows, turnedOffBy } from "./securityRows";
import { reportProblem } from "../../lib/problemReport";
import { lockCopy, timeoutLabel, wipeWarning } from "../../lock/lockCopy";
import { useType } from "../../services/type";
import { exportAll } from "../../lib/exportAll";
import { shareFile } from "../../lib/share";

const WIPE_AFTER: (number | null)[] = [null, 5, 10];
const PREVIEWS = ["none", "storage", "thermalSerious", "thermalCritical", "lowPower", "battery", "delivering"] as const;

/** S52: few settings, phrased as trade-offs, no telemetry switch because there is no telemetry. */
export function Settings() {
  const type = useType();
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const router = useRouter();
  const { prefs, updatePrefs, lock, setDelivery, engine, store, storageKind } = useAppServices();
  const { tier } = useEntitlement();
  const { manager, state: licence } = useLicenceState();
  const [passcode, setPasscode] = useState<"set" | "change" | "off">("set");
  const [passcodeOpen, setPasscodeOpen] = useState(false);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [wordsOpen, setWordsOpen] = useState(false);
  const { service, state: recordings } = useRecordings();
  const words = recordings?.learned ?? [];
  const [exported, setExported] = useState<string | null>(null);
  const [preview, setPreview] = useState<(typeof PREVIEWS)[number]>("none");
  const label = biometricLabel(t, lock.kind);
  const copy = lockCopy(t, lock.kind, label);
  const setLock = (patch: Partial<typeof prefs.lock>) => updatePrefs((p) => ({ lock: { ...p.lock, ...patch } }));
  const rows = securityRows(Platform.OS, prefs.lock.enabled, hidesInRecents());

  const runExport = async () => {
    const file = await exportAll(store, { facts: t("export.facts"), personas: t("export.personas") });
    /* A browser download has no share sheet to show it happened; native share sheets are their own confirmation. */
    if ((await shareFile(file, t("export.all"))) && Platform.OS === "web") setExported(t("export.downloaded", { file: file.filename }));
  };

  /* The browser has no store to ask, and the desktop build restores with a licence key on the paywall. */
  const storeRestores = !!manager?.store && manager.store !== "licence-key";
  const restoreLine = () => {
    const r = licence?.restore;
    if (r?.kind === "running") return t("paywall.restoring");
    if (r?.kind === "done") return t("paywall.restored", { count: r.found });
    return r?.kind === "failed" ? t("paywall.restoreFailed") : undefined;
  };

  const askPasscode = (what: typeof passcode) => {
    setPasscode(what);
    setPasscodeOpen(true);
  };
  /* Whoever is handed the open phone can turn the lock on, not off, and not put their own passcode in place of the owner's. */
  const toggleLock = async (on: boolean) => {
    if (on) return lock.kind === "passcode" ? askPasscode("set") : setLock({ enabled: true });
    const by = turnedOffBy(lock);
    if (by === "passcode") askPasscode("off");
    else if (!by || (await lock.unlock(t("lock.turnOff"), t("chats.cancel")))) setLock({ enabled: false });
  };
  const submitPasscode = async (code: string) => {
    if (passcode === "set") {
      await lock.setPasscode(code);
      setPasscodeOpen(false);
      setLock({ enabled: true });
      return true;
    }
    if (!(await lock.unlockWithPasscode(code))) return false;
    if (passcode === "change") setPasscode("set");
    else {
      setPasscodeOpen(false);
      setLock({ enabled: false });
    }
    return true;
  };

  const applyPreview = (p: (typeof PREVIEWS)[number]) => {
    setPreview(p);
    setDelivery(null);
    switch (p) {
      case "storage":
        return setDeviceStateForPreview({ ...idleDeviceState, recommendation: { kind: "storageFull", freeBytes: 0 } });
      case "thermalSerious":
        return setDeviceStateForPreview({ ...idleDeviceState, thermal: "serious", recommendation: { kind: "switchToInstant", reason: "thermal", auto: false } });
      case "thermalCritical":
        return setDeviceStateForPreview({ ...idleDeviceState, thermal: "critical", recommendation: { kind: "pause", reason: "thermal" } });
      case "lowPower":
        return setDeviceStateForPreview({ ...idleDeviceState, battery: { level: 0.15, lowPowerMode: true }, recommendation: { kind: "switchToInstant", reason: "lowPower", auto: true } });
      case "battery":
        return setDeviceStateForPreview({ ...idleDeviceState, battery: { level: 0.18, lowPowerMode: false }, recommendation: { kind: "switchToInstant", reason: "battery", auto: false } });
      case "delivering":
        setDeviceStateForPreview(idleDeviceState);
        return setDelivery({ id: "writer", status: "delivering", progress: 0.41, totalBytes: 1.3 * 1024 ** 3, source: Platform.OS === "android" ? "play" : "https" });
      default:
        return setDeviceStateForPreview(idleDeviceState);
    }
  };

  return (
    <Screen header={{ back: true, title: t("settings.title") }} testID="settings">
      <Section title={t("settings.appearance")}>
        <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("settings.appearance.theme")}</Text>
        <Segmented<ThemeMode>
          testID="theme-mode"
          options={[
            { value: "auto", label: t("settings.appearance.auto") },
            { value: "dark", label: t("settings.appearance.dark") },
            { value: "light", label: t("settings.appearance.light") },
          ]}
          value={prefs.themeMode}
          onChange={(m) => updatePrefs({ themeMode: m })}
        />
        <Row testID="row-language" label={t("settings.language.ui")} value={languageName(i18n.language)} onPress={() => router.push("/settings/language")} chevron />
      </Section>

      {service ? (
        <Section title={t("settings.words")}>
          <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("settings.words.sub")}</Text>
          {words.length ? <Row testID="row-words" label={t("settings.words.list")} value={String(words.length)} onPress={() => setWordsOpen(true)} chevron /> : null}
        </Section>
      ) : null}

      <Section title={t("settings.security")}>
        <Row testID="row-lock" label={copy.require} sub={copy.explain} toggle={prefs.lock.enabled} onToggle={(on) => void toggleLock(on)} />
        {prefs.lock.enabled ? (
          <View style={styles.inset}>
            <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("lock.delay")}</Text>
            <Segmented testID="lock-timeout" options={LOCK_TIMEOUTS.map((s) => ({ value: s, label: timeoutLabel(t, s) }))} value={prefs.lock.timeoutSec} onChange={(s) => setLock({ timeoutSec: s })} />
          </View>
        ) : null}
        {lock.kind === "passcode" && lock.passcodeSet ? <Row label={t("passcode.change")} onPress={() => askPasscode(prefs.lock.enabled ? "change" : "set")} chevron /> : null}
        {rows.hideInSwitcher ? (
          <Row
            testID="row-hide"
            label={t("settings.security.hideInSwitcher")}
            sub={t(Platform.OS === "android" ? "settings.security.hideInSwitcher.android" : "settings.security.hideInSwitcher.sub")}
            toggle={prefs.lock.hideInSwitcher}
            onToggle={(v) => setLock({ hideInSwitcher: v })}
          />
        ) : null}
        {rows.screenshots ? (
          <Row
            testID="row-screenshots"
            label={t("settings.security.screenshots")}
            sub={canBlockScreenshots() ? t("settings.security.screenshots.android") : t("settings.security.screenshots.ios")}
            toggle={prefs.lock.screenshotProtection}
            onToggle={(v) => setLock({ screenshotProtection: v })}
          />
        ) : null}
        {rows.panicWipe ? (
          <>
            <Text style={[type.bodySmall, styles.label, { color: theme.text2 }]}>{t("settings.security.panicWipe")}</Text>
            <Segmented<string>
              testID="wipe-after"
              options={WIPE_AFTER.map((n) => ({ value: String(n), label: n === null ? t("settings.off") : t("settings.security.attempts", { count: n }) }))}
              value={String(prefs.lock.wipeAfterFailed)}
              onChange={(v) => setLock({ wipeAfterFailed: v === "null" ? null : Number(v) })}
            />
          </>
        ) : null}
        <Text style={[type.bodySmall, styles.label, { color: theme.text2 }]}>{t("settings.security.clipboard")}</Text>
        <Segmented<number>
          testID="clipboard-expiry"
          options={[
            { value: 0, label: t("settings.off") },
            { value: 60, label: t("settings.security.seconds", { count: 60 }) },
          ]}
          value={prefs.clipboardExpirySec}
          onChange={(s) => updatePrefs({ clipboardExpirySec: s })}
        />
        {Platform.OS === "web" ? null : <Text style={[type.caption, { color: theme.text3 }]}>{t("settings.security.clipboard.sub")}</Text>}
      </Section>

      <Section title={t("settings.chat")}>
        <Row
          testID="row-family-safe"
          label={t("settings.chat.familySafe")}
          sub={t("settings.chat.familySafeSub")}
          toggle={prefs.contentSafety}
          onToggle={(v) => updatePrefs({ contentSafety: v })}
        />
      </Section>

      <Section title={t("settings.storageSection")}>
        <Row testID="row-storage" label={t("storage.title")} onPress={() => router.push("/settings/storage")} chevron />
        <Row testID="row-export" label={t("export.all")} sub={exported ?? t("export.allHint")} onPress={() =>
          void runExport().catch((e: unknown) => {
            console.warn("[export]", e);
            setExported(t("share.sendFailed"));
          })
        } chevron />
        <Row testID="row-proof" label={t("proof.title")} onPress={() => router.push("/proof")} chevron />
        <Row testID="row-wipe" label={t("wipe.title")} sub={t("wipe.row")} onPress={() => setWipeOpen(true)} danger chevron />
      </Section>

      <Section title={t("settings.about")}>
        <Row
          testID="row-report-problem"
          label={t("about.report")}
          sub={t("about.reportSub")}
          onPress={() => reportProblem({ engineId: engine.engine.id, modelId: engine.model.id, storageKind })}
          chevron
        />
        <Row testID="row-about" label={t("about.title")} onPress={() => router.push("/settings/about")} chevron />
      </Section>

      {/* The only place in the app that says Pro exists without a locked tap first (§12.3). */}
      <Section title={t("paywall.entry.title")}>
        <Row testID="row-pro" label={t("paywall.seeWhatsIn")} sub={t(`paywall.entry.sub.${tier}`)} value={t(`paywall.tier.${tier}`)} onPress={() => openPaywall()} chevron />
        {storeRestores ? <Row testID="row-restore" label={t("paywall.restore")} sub={restoreLine()} onPress={() => void manager?.restore()} disabled={licence?.restore.kind === "running"} /> : null}
      </Section>

      {__DEV__ ? (
        <Section title={t("settings.advanced")}>
          <Text style={[type.bodySmall, { color: theme.text2 }]}>{t("settings.advanced.preview")}</Text>
          <Segmented testID="preview-state" options={PREVIEWS.map((p) => ({ value: p, label: p }))} value={preview} onChange={applyPreview} />
          {Platform.OS === "web" ? null : (
            <Row
              testID="row-force-rtl"
              label={t("settings.advanced.rtl")}
              toggle={I18nManager.isRTL}
              onToggle={(v) => {
                I18nManager.allowRTL(v);
                I18nManager.forceRTL(v);
                DevSettings.reload();
              }}
            />
          )}
        </Section>
      ) : null}

      <PasscodeSheet
        visible={passcodeOpen}
        mode={passcode === "set" ? "set" : "verify"}
        action={t(passcode === "off" ? "lock.turnOff" : "passcode.change")}
        warning={passcode === "set" ? null : wipeWarning(t, lock.failed, prefs.lock.wipeAfterFailed)}
        onClose={() => setPasscodeOpen(false)}
        onSubmit={submitPasscode}
      />
      <WipeSheet visible={wipeOpen} onClose={() => setWipeOpen(false)} />
      {service ? <WordsSheet visible={wordsOpen && words.length > 0} onClose={() => setWordsOpen(false)} words={words} onForget={(w) => void service.forget(w)} /> : null}
    </Screen>
  );
}

export function languageName(tag: string): string {
  if (tag in LOCALE_NAMES) return LOCALE_NAMES[tag as keyof typeof LOCALE_NAMES];
  try {
    return new Intl.DisplayNames([tag], { type: "language" }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

const styles = StyleSheet.create({ inset: { paddingTop: 8 }, label: { paddingTop: 12 } });
