import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import type { SharePayload } from "@inborn/core";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { AppServicesProvider, useAppServices } from "../services/AppServices";
import { applyThemeMode, useTheme } from "../services/theme";
import { mergePrefs } from "../services/prefsTypes";
import { readPrefsRaw } from "../services/prefsStore";
import { useAppFonts } from "../services/fonts";
import { Banners } from "../components/shell/Banners";
import { DeviceExplainSheet } from "../components/shell/DeviceExplainSheet";
import { BANNER_TOP, BannerInsetContext } from "../components/shell/bannerInset";
import { PrivacyCover } from "../lock/PrivacyCover";
import { LockScreen } from "../lock/LockScreen";
import { Seal } from "../components/Seal";
import { WebShell } from "../web/WebShell";
import { useShareTarget } from "../share";
import { useDocumentDrop } from "../documents/drop";
import { queueDroppedPaths } from "../documents/dropQueue";
import { chatPath, openChatRoute } from "../lib/chatPath";
import { closeOpenSheets } from "../lib/openSheets";
import { arrivalGate } from "../lib/arrivalGate";
import { ModalGuardContext, useModalsHeld } from "../lib/modalGuard";
import { WideShell } from "../components/shell/WideShell";
import { CommandPalette } from "../components/shell/CommandPalette";
import { SIDEBAR_WIDTH, isWide } from "../lib/layout";
import { useLayoutMode } from "../lib/useLayout";
import { useDesktopKeys } from "../components/shell/useDesktopKeys";
import { setShortcutsBlocked, useShortcut } from "../lib/shortcuts";
import { closeSidePanel } from "../lib/sidePanel";
import { toggleSidebar, useSidebarOpen } from "../lib/sidebar";
import { QaBridge } from "../qa/Bridge";

/* The stored theme is applied before the first paint (QA B14): the splash, the lock screen and the status bar never show the system scheme first. */
applyThemeMode(mergePrefs(readPrefsRaw(), Date.now()).themeMode);

export default function RootLayout() {
  /* Plex is the brand (§9.3): nothing draws in a system face while the files register. */
  const fontsReady = useAppFonts();
  return (
    <SafeAreaProvider>
      {!fontsReady ? <Splash /> : (
      <AppServicesProvider fallback={<Splash />}>
        <WebShell>
          <Shell />
        </WebShell>
      </AppServicesProvider>
      )}
    </SafeAreaProvider>
  );
}

/** Boot takes a moment on the web (wllama probe) and the first phone launch (key + database): the sealed ring, nothing else. */
function Splash() {
  const { theme, scheme } = useTheme();
  return (
    <View style={[styles.splash, { backgroundColor: theme.bg }]}>
      <Seal size={72} state="sealed" label="Inborn" haptics={false} />
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
    </View>
  );
}

function Shell() {
  const { theme, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { lock, prefs, captured, openShared } = useAppServices();
  const [bannerInset, setBannerInset] = useState(0);
  const mode = useLayoutMode();
  /* The legal and lock screens own the whole window. */
  const segments = useSegments();
  const fullBleed = segments[0] === "legal" || segments[0] === "lock";
  const wide = isWide(mode) && !fullBleed;
  /* The sidebar lists chats: on a tablet they are one room of the app, so it stands only there. */
  const sidebar = useSidebarOpen() && (chatPath() === "/" || segments[0] === "chat");
  const [palette, setPalette] = useState(false);
  useDesktopKeys(wide);
  useEffect(() => {
    setShortcutsBlocked(lock.locked);
    if (lock.locked) setPalette(false);
  }, [lock.locked]);
  useShortcut("palette", () => wide && setPalette((p) => !p));
  useShortcut("toggle-sidebar", () => wide && toggleSidebar());
  /* Esc is Stop; with the palette up it is also the way out of it. */
  useShortcut("stop", () => setPalette(false));
  /* A window narrowed back to the phone shell has nowhere to put either of them. */
  useEffect(() => {
    if (wide) return;
    setPalette(false);
    closeSidePanel();
  }, [wide]);
  /* Whatever screen was up gives way to what another app shared in (§7.7), once the owner is in: opening it can raise a sheet of its own. */
  const takeShared = useRef<(payload: SharePayload) => void>(() => {});
  takeShared.current = (payload) => {
    closeOpenSheets();
    if (!openShared(payload)) openChatRoute(router);
    else if (router.canGoBack()) router.dismissTo("/");
  };
  const [gate] = useState(() => arrivalGate<SharePayload>((payload) => takeShared.current(payload)));
  useShareTarget(gate.arrive);
  useEffect(() => gate.setOpen(!lock.locked && !lock.covered), [gate, lock.locked, lock.covered]);
  /* On iOS the paywall is a native page above this view: it would hide the lock and swallow its passcode sheet. */
  const underPaywall = Platform.OS === "ios" && lock.locked && segments[0] === "paywall";
  useEffect(() => {
    if (underPaywall && router.canGoBack()) router.back();
  }, [underPaywall, router]);
  /* §8.9: a file dropped anywhere on the desktop window is a document; the library screen takes it from here. */
  useDocumentDrop(
    useCallback(
      (paths: string[]) => {
        queueDroppedPaths(paths);
        router.push("/documents");
      },
      [router],
    ),
  );
  /* Android empties the preview itself; without a lock the cover would only flash behind permission questions there. */
  const cover = (lock.covered && prefs.lock.hideInSwitcher && (prefs.lock.enabled || Platform.OS === "ios")) || (captured && prefs.lock.screenshotProtection);
  const held = useModalsHeld(lock.locked);
  const guard = useMemo(() => ({ held, cover: cover ? <PrivacyCover captured={captured} /> : null }), [held, cover, captured]);
  const stack = (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.bg } }}>
      <Stack.Screen name="chats" options={{ animation: "slide_from_left" }} />
      {/* In the opening it is the next page; from a locked tap it is a sheet over it. */}
      <Stack.Screen name="paywall" options={({ route }) => ({ presentation: (route.params as { intro?: string } | undefined)?.intro ? "card" : "modal" })} />
    </Stack>
  );
  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      {/* The lock screen only covers what is under it: a screen reader, or any app allowed to read the screen, would still get the text. */}
      <View style={styles.root} importantForAccessibility={lock.locked ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={lock.locked}>
        <ModalGuardContext.Provider value={guard}>
          <BannerInsetContext.Provider value={bannerInset}>
            {wide ? (
              <WideShell mode={mode} sidebar={sidebar}>
                {stack}
              </WideShell>
            ) : (
              stack
            )}
          </BannerInsetContext.Provider>
          {/* Under the header of whichever screen is up (§8.8); its measured height reaches screens that keep a row there (QA F13). Beside a sidebar it sits over the column, not over the list. */}
          <View pointerEvents="box-none" style={[styles.banners, { top: insets.top + BANNER_TOP, left: wide && sidebar ? SIDEBAR_WIDTH : 0 }]} onLayout={(e) => setBannerInset(Math.round(e.nativeEvent.layout.height))}>
            <Banners />
          </View>
          {wide ? <CommandPalette visible={palette} onClose={() => setPalette(false)} /> : null}
          {/* §8.8 row 4c: app-wide, like the strip above it — the switch happens wherever the user is. */}
          <DeviceExplainSheet />
        </ModalGuardContext.Provider>
      </View>
      {guard.cover}
      {lock.locked ? <LockScreen /> : null}
      <QaBridge />

      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  splash: { flex: 1, alignItems: "center", justifyContent: "center" },
  banners: { position: "absolute", right: 0 },
});
