import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { attemptsLeft, showCountdown } from "@inborn/core";
import { biometricLabel } from "@inborn/i18n";

import { useTheme } from "../services/theme";
import { useAppServices } from "../services/AppServices";
import { Seal } from "../components/Seal";
import { Button, MonoLabel } from "../components/shell/primitives";
import { PasscodeSheet } from "./PasscodeSheet";
import { WipeSheet } from "../screens/Settings/WipeSheet";
import { font } from "../services/type";
import { sentence } from "./lockCopy";
import { useInertOutside } from "./useInertOutside";

/** S53: the seal, "Locked", the biometric prompt by itself, a passcode as the fallback. Rendered above everything while locked. */
export function LockScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { lock, prefs, storageKind } = useAppServices();
  const [passcodeOpen, setPasscodeOpen] = useState(false);
  const [wipeOpen, setWipeOpen] = useState(false);
  const prompted = useRef(false);
  const rootRef = useRef<View>(null);
  useInertOutside(rootRef);
  const label = biometricLabel(t, lock.kind);
  const biometric = lock.kind !== "passcode";
  /* With no passcode of ours, the phone's own code still opens the app after its fingerprints or face were removed. */
  const system = biometric || (!lock.passcodeSet && lock.deviceLock);
  const left = attemptsLeft(lock.failed, prefs.lock.wipeAfterFailed);
  const countdown = showCountdown(lock.failed, prefs.lock.wipeAfterFailed) && left !== null ? t("lock.attemptsLeft", { count: left }) : null;

  useEffect(() => {
    if (!lock.ready || prompted.current) return;
    prompted.current = true;
    if (system) void lock.unlock(t("lock.prompt"), t("chats.cancel"));
    else if (lock.passcodeSet) setPasscodeOpen(true);
  }, [lock, system, t]);

  return (
    <View ref={rootRef} testID="lock-screen" style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: theme.bg, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
      <View style={styles.center}>
        {/* A finger holds the seal; a keyboard or screen reader activates it. Every path lands on the same two-step WipeSheet (F397). */}
        <Pressable
          testID="lock-seal"
          accessibilityRole="button"
          accessibilityLabel={t("wipe.title")}
          onLongPress={() => setWipeOpen(true)}
          delayLongPress={1200}
          onPress={Platform.OS === "web" ? (e) => keyboardPress(e) && setWipeOpen(true) : undefined}
          {...(Platform.OS === "web" ? null : { accessibilityActions: [{ name: "activate" as const }], onAccessibilityAction: () => setWipeOpen(true) })}
        >
          <Seal size={72} state="sealed" label={t("chat.sealed")} haptics={false} />
        </Pressable>
        <MonoLabel color={theme.text2} style={styles.locked} testID="lock-label">
          {t("lock.locked")}
        </MonoLabel>
        <Text style={[styles.explain, { color: theme.text2 }]}>{sentence(t(`${biometric ? "lock.lockedExplain" : "lock.lockedExplainPasscode"}${Platform.OS === "web" && storageKind !== "sqlcipher" ? ".web" : ""}`, { biometric: label }))}</Text>
        {countdown ? (
          <Text testID="wipe-countdown" style={[styles.explain, { color: theme.danger }]}>
            {countdown}
          </Text>
        ) : null}
      </View>
      <View style={styles.actions}>
        {system ? <Button testID="unlock-biometric" title={biometric ? t("lock.unlockWith", { biometric: label }) : t("lock.unlock")} onPress={() => void lock.unlock(t("lock.prompt"), t("chats.cancel"))} /> : null}
        {lock.passcodeSet ? (
          <Button testID="unlock-passcode" title={t("lock.usePasscode")} variant={biometric ? "link" : "cta"} onPress={() => setPasscodeOpen(true)} />
        ) : lock.ready && !system ? (
          <Text style={[styles.explain, { color: theme.danger }]}>{t("lock.noPasscode")}</Text>
        ) : null}
      </View>
      <PasscodeSheet visible={passcodeOpen} mode="verify" onClose={() => setPasscodeOpen(false)} onSubmit={lock.unlockWithPasscode} warning={countdown} />
      <WipeSheet visible={wipeOpen} onClose={() => setWipeOpen(false)} />
    </View>
  );
}

/** On the web the seal is a <button>: Enter, Space and a screen reader click it with `detail` 0, a pointer with 1 or more. */
function keyboardPress(e: unknown): boolean {
  const n = (e as { nativeEvent?: { detail?: number; key?: string } }).nativeEvent;
  return n?.detail === 0 || !!n?.key;
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: 24, justifyContent: "space-between" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16 },
  locked: { marginTop: 8 },
  explain: { ...font("sans"), fontSize: 15, lineHeight: 22, textAlign: "center", maxWidth: 320 },
  actions: { gap: 4 },
});
