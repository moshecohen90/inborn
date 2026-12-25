import { useCallback, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { clock, formatBytes } from "@inborn/core";
import { Icon, MIN_TOUCH, radius, type IconName } from "@inborn/ui";
import { Seal } from "../../components/Seal";
import { SheetItem } from "../../components/chat/Sheet";
import { BannerSpacer } from "../../components/shell/bannerInset";
import { MonoLabel } from "../../components/shell/primitives";
import { RenameField } from "../../components/shell/RenameField";
import { Sheet } from "../../components/shell/Sheet";
import { listClipping } from "../../lib/listClipping";
import { useTheme } from "../../lib/theme";
import { useContentMaxWidth } from "../../lib/useLayout";
import { useUndo } from "../../lib/useUndo";
import { useRecordings } from "../../recordings";
import { useLevel } from "../../recordings/useLevel";
import { useAppServices } from "../../services/AppServices";
import { useType } from "../../services/type";
import { ItemRow } from "./ItemRow";
import { RecordButton } from "./RecordButton";
import { RecordSheet } from "./RecordSheet";
import { rowMeta } from "./meta";
import { useRecord } from "./useRecord";

/* The example makes room once there is something of one's own to look at. */
const EXAMPLE_UNTIL = 3;

/** The first screen on a phone: one thing to do, and what was kept so far. */
export function Home() {
  const theme = useTheme();
  const type = useType();
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const maxWidth = useContentMaxWidth();
  const { service, state } = useRecordings();
  const { meter } = useAppServices();
  const flow = useRecord();
  const [menu, setMenu] = useState<{ id: string; renaming: boolean } | null>(null);
  const { pendingId, request, undo } = useUndo((id) => service?.remove(id));
  const open = useCallback((id: string) => router.push({ pathname: "/item/[id]", params: { id } }), [router]);
  const openMenu = useCallback((id: string) => setMenu({ id, renaming: false }), []);
  if (!service || !state) return null;

  const { live, work, importing } = state;
  const own = state.recordings.filter((r) => r.origin !== "sample").length;
  const items = state.recordings.filter((r) => r.id !== pendingId && r.id !== live?.id && (r.origin !== "sample" || own < EXAMPLE_UNTIL));
  const fresh = own === 0;
  const chosen = menu && state.recordings.find((r) => r.id === menu.id);
  const closeMenu = () => setMenu(null);
  const column = { width: "100%", maxWidth, alignSelf: "center" } as const;

  const top = (
    <View style={styles.top}>
      {fresh ? (
        <View style={styles.intro}>
          <Text accessibilityRole="header" style={[type.display, styles.centred, { color: theme.text }]}>
            {t("home.headline")}
          </Text>
          <Text style={[type.body, styles.centred, { color: theme.text2 }]}>{t("home.sub")}</Text>
        </View>
      ) : null}
      {live ? <LiveRecording paused={live.paused} onPress={() => router.push("/recording")} /> : <RecordButton size={fresh ? 120 : 88} onPress={flow.begin} />}
      {fresh ? <Text style={[type.bodySmall, styles.centred, { color: theme.text2 }]}>{t("home.airplane")}</Text> : null}
      <View style={styles.tiles}>
        <Tile testID="open-audio" icon="waveform" label={t("home.openAudio")} disabled={!!importing} onPress={() => void flow.openAudio()} />
        <Tile testID="open-chat" icon="message" label={t("home.ask")} onPress={() => router.push("/chat")} />
      </View>
      {importing ? (
        <View testID="importing" style={[styles.importing, { borderColor: theme.border, backgroundColor: theme.surface1 }]}>
          <View style={styles.flex}>
            <Text numberOfLines={1} style={[type.body, { color: theme.text }]}>
              {importing.name}
            </Text>
            <Text style={[type.mono, { color: theme.text2 }]}>{t("home.importing", { percent: Math.floor(importing.share * 100) })}</Text>
          </View>
          <IconButton testID="cancel-import" icon="x" label={t("chats.cancel")} onPress={() => service.cancelImport()} />
        </View>
      ) : null}
      {items.length ? <MonoLabel style={styles.listLabel}>{t("home.list")}</MonoLabel> : null}
    </View>
  );

  return (
    <View testID="home" style={[styles.flex, { backgroundColor: theme.bg, paddingTop: insets.top }]}>
      <View style={[styles.header, column]}>
        <View style={styles.brand}>
          <Seal size={24} state="sealed" label="Inborn" />
          <Text style={[type.heading, { color: theme.text }]}>Inborn</Text>
        </View>
        {state.recordings.length ? <IconButton testID="open-search" icon="search" label={t("chats.search")} onPress={() => router.push("/search")} /> : null}
        <IconButton testID="open-settings" icon="settings" label={t("settings.title")} onPress={() => router.push("/settings")} />
      </View>
      <BannerSpacer />
      <FlatList
        {...listClipping}
        data={items}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={top}
        renderItem={({ item }) => <ItemRow row={item} meta={rowMeta(t, i18n.language, item, { live, work })} onOpen={open} onMenu={openMenu} onDelete={request} />}
        contentContainerStyle={[styles.list, column]}
      />
      {/* The one number every private app should be able to show; it opens the proof. */}
      <Pressable testID="open-proof" accessibilityRole="button" onPress={() => router.push("/proof")} style={[styles.footer, { borderTopColor: theme.border, paddingBottom: insets.bottom }]}>
        <Text style={[type.mono, { color: theme.text3 }]}>{t("proof.outIn", { out: formatBytes(meter.out), in: formatBytes(meter.in) })}</Text>
      </Pressable>
      {pendingId ? (
        <View testID="undo-toast" style={[styles.toast, { backgroundColor: theme.surface2, borderColor: theme.border, bottom: insets.bottom + 56 }]}>
          <Text numberOfLines={1} style={[type.body, styles.flex, { color: theme.text }]}>
            {t("home.deleted")}
          </Text>
          <Pressable testID="undo" accessibilityRole="button" onPress={undo} style={styles.undo}>
            <Text style={[type.body, type.strong, { color: theme.accent }]}>{t("chats.undo")}</Text>
          </Pressable>
        </View>
      ) : null}
      <RecordSheet flow={flow} />
      <Sheet visible={!!chosen} onClose={closeMenu} title={chosen?.title} testID="item-menu">
        {chosen && menu.renaming ? (
          <RenameField
            testID="item-title"
            value={chosen.title}
            onCancel={closeMenu}
            onSave={(title) => {
              closeMenu();
              void service.rename(chosen.id, title);
            }}
          />
        ) : chosen ? (
          <View>
            <SheetItem testID="item-rename" label={t("chats.rename")} onPress={() => setMenu({ id: chosen.id, renaming: true })} />
            <SheetItem
              testID="item-delete"
              label={t("chats.delete")}
              danger
              onPress={() => {
                closeMenu();
                request(chosen.id);
              }}
            />
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

function LiveRecording({ paused, onPress }: { paused: boolean; onPress: () => void }) {
  const theme = useTheme();
  const type = useType();
  const { t } = useTranslation();
  const { ms } = useLevel();
  return (
    <Pressable testID="live-recording" accessibilityRole="button" onPress={onPress} style={[styles.live, { borderColor: theme.border, backgroundColor: theme.surface1 }]}>
      <View style={[styles.dot, { backgroundColor: paused ? theme.text3 : theme.danger }]} />
      <Text style={[type.body, type.strong, { color: theme.text }]}>{t(paused ? "recorder.paused" : "recorder.recording")}</Text>
      <Text style={[type.mono, { color: theme.text2 }]}>{clock(ms)}</Text>
      <Icon name="chevronRight" size={18} color={theme.text3} />
    </Pressable>
  );
}

function Tile({ icon, label, onPress, disabled, testID }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; testID: string }) {
  const theme = useTheme();
  const type = useType();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, { borderColor: theme.border, backgroundColor: pressed ? theme.surface2 : theme.surface1, opacity: disabled ? 0.4 : 1 }]}
    >
      <Icon name={icon} size={22} color={theme.text2} />
      <Text style={[type.bodySmall, styles.centred, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

function IconButton({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID: string }) {
  const theme = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.iconButton}>
      <Icon name={icon} size={22} color={theme.text2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", minHeight: MIN_TOUCH, paddingLeft: 16, paddingRight: 6 },
  brand: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  iconButton: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: "center", justifyContent: "center" },
  list: { paddingHorizontal: 16, paddingBottom: 96, flexGrow: 1 },
  top: { gap: 20, paddingTop: 24 },
  intro: { gap: 8 },
  centred: { textAlign: "center" },
  tiles: { flexDirection: "row", gap: 12 },
  tile: { flex: 1, minHeight: 76, alignItems: "center", justifyContent: "center", gap: 8, padding: 12, borderWidth: 1, borderRadius: radius.card },
  importing: { flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingVertical: 8, borderWidth: 1, borderRadius: radius.card },
  listLabel: { paddingTop: 8 },
  live: { flexDirection: "row", alignItems: "center", alignSelf: "center", gap: 10, minHeight: 56, paddingHorizontal: 20, borderWidth: 1, borderRadius: radius.pill },
  dot: { width: 10, height: 10, borderRadius: 5 },
  footer: { alignItems: "center", justifyContent: "center", paddingTop: 12, minHeight: MIN_TOUCH, borderTopWidth: StyleSheet.hairlineWidth },
  toast: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, minHeight: 48, borderWidth: 1, borderRadius: radius.control },
  undo: { minHeight: MIN_TOUCH, justifyContent: "center" },
});
