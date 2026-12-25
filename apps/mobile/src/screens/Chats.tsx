import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { AppModal } from "../components/shell/AppModal";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, MIN_TOUCH, radius } from "@inborn/ui";
import type { Chat, ChatStore, SearchHit } from "@inborn/core";
import { formatWhen } from "../lib/when";
import { retentionDaysLeft } from "../services/retention";
import { useShortcut } from "../lib/shortcuts";
import { listClipping } from "../lib/listClipping";
import { useTheme } from "../lib/theme";
import { useKeyboardLift } from "../lib/keyboard";
import { SheetItem } from "../components/chat/Sheet";
import { shape } from "../components/chat/styles";
import { useType } from "../services/type";
import { Fab, FloatingToolbar, GlassFill, materialChrome, panelColor, panelStyle } from "../components/shell/NativeChrome";
import { SwipeRow } from "./chat/SwipeRow";
import { deviceNoun } from "../lib/deviceNoun";
import { useOpenSheet } from "../lib/openSheets";
import { BannerSpacer } from "../components/shell/bannerInset";

/* A swipe needs a finger: in a browser the row's menu is a visible button the keyboard reaches (F383). */
const rowMenuButton = Platform.OS === "web";

export interface ChatsProps {
  store: ChatStore;
  activeChatId: string | null;
  onClose: () => void;
  /** In the wide shell's sidebar the pane is permanent: no close button, and the header keeps the safe inset of the window, not of a pushed screen. */
  embedded?: boolean;
  onOpenChat: (chat: Chat) => void;
  onNewChat: () => void;
  onDeleted: (chatId: string) => void;
  /** S52 auto-delete setting (0 = off): rows show "Deletes in N days" (S20). */
  autoDeleteDays?: number;
  /** Changes when chats were removed elsewhere (auto-delete); the list reloads. */
  version?: number;
}

const UNDO_MS = 5_000;
type Menu = { chat: Chat; renaming: boolean; title: string };
type Pending = { chat: Chat; timer: ReturnType<typeof setTimeout> };

/** S20 chats: one list by date, search with snippets, rename, swipe to delete with undo. */
export function Chats({ store, activeChatId, onClose, embedded = false, onOpenChat, onNewChat, onDeleted, autoDeleteDays = 0, version = 0 }: ChatsProps) {
  const type = useType();
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const lift = useKeyboardLift();
  const [chats, setChats] = useState<Chat[]>([]);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const pending = useRef<Pending | null>(null);

  const refresh = useCallback(async () => setChats(await store.listChats()), [store]);
  useEffect(() => {
    refresh().catch((e: unknown) => console.warn("listChats", e));
  }, [refresh, version]);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setHits(null);
      return;
    }
    let alive = true;
    store
      .search(q)
      .then((h) => {
        if (alive) setHits(h);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [query, store]);

  const commitDelete = useCallback(async () => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    try {
      await store.deleteChats([p.chat.id]);
      onDeleted(p.chat.id);
      await refresh();
    } finally {
      setPendingId((id) => (id === p.chat.id ? null : id));
    }
  }, [store, onDeleted, refresh]);
  const commitRef = useRef(commitDelete);
  commitRef.current = commitDelete;
  // Leaving the screen while a delete is still undoable commits it.
  useEffect(() => () => void commitRef.current(), []);

  const requestDelete = (chat: Chat) => {
    setMenu(null);
    void commitDelete();
    pending.current = { chat, timer: setTimeout(() => void commitRef.current(), UNDO_MS) };
    setPendingId(chat.id);
  };

  const undo = () => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    setPendingId(null);
  };

  const saveRename = async () => {
    if (!menu) return;
    const title = menu.title.trim();
    setMenu(null);
    if (title && title !== menu.chat.title) {
      await store.renameChat(menu.chat.id, title);
      await refresh();
    }
  };

  useShortcut("new-chat", onNewChat);

  const visible = useMemo(() => chats.filter((c) => c.id !== pendingId), [chats, pendingId]);
  const searchResults = useMemo(() => {
    if (!hits) return null;
    const byChat = new Map<string, { chat: Chat; snippets: string[] }>();
    for (const h of hits) {
      const chat = visible.find((c) => c.id === h.chatId);
      if (!chat) continue;
      const entry = byChat.get(h.chatId) ?? { chat, snippets: [] };
      if (h.messageId && entry.snippets.length < 2) entry.snippets.push(h.snippet);
      byChat.set(h.chatId, entry);
    }
    return [...byChat.values()];
  }, [hits, visible]);

  const now = Date.now();
  const renderRow = (item: Chat) => {
    const daysLeft = retentionDaysLeft(item, autoDeleteDays, now);
    const openMenu = () => setMenu({ chat: item, renaming: false, title: item.title });
    const row = (
      <Pressable
        testID={`chat-row-${item.id}`}
        accessibilityRole="button"
        onPress={() => onOpenChat(item)}
        onLongPress={openMenu}
        /* Without this the row exposes no long-press action, so rename is unreachable to an accessibility client (F215). */
        accessibilityActions={[{ name: "longpress", label: t("chats.more") }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === "longpress") openMenu();
        }}
        style={({ pressed }) => [styles.row, { borderColor: theme.border, backgroundColor: pressed || item.id === activeChatId ? theme.surface1 : theme.bg }]}
      >
        <View style={styles.rowText}>
          <Text numberOfLines={1} style={[type.body, { color: theme.text }]}>
            {item.title || t("newChat.title")}
          </Text>
          {daysLeft !== null ? (
            <Text testID={`chat-deletes-${item.id}`} style={[type.caption, { color: theme.text3 }]}>
              {t("chats.deletesIn", { count: daysLeft })}
            </Text>
          ) : null}
        </View>
        <Text style={[type.mono, { color: theme.text3 }]}>{formatWhen(item.updatedAt, i18n.language)}</Text>
      </Pressable>
    );
    return (
      <SwipeRow actions={[{ key: "delete", testID: `swipe-delete-${item.id}`, label: t("chats.delete"), color: theme.danger, onPress: () => requestDelete(item) }]}>
        {rowMenuButton ? (
          <View style={styles.rowLine}>
            <View style={styles.grow}>{row}</View>
            <Pressable
              testID={`chat-more-${item.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${t("chats.more")}: ${item.title || t("newChat.title")}`}
              onPress={openMenu}
              style={({ pressed, focused }: { pressed: boolean; focused?: boolean }) => [styles.more, { borderColor: theme.border, backgroundColor: pressed || focused || item.id === activeChatId ? theme.surface1 : theme.bg }]}
            >
              <Icon name="more" size={18} color={theme.text2} />
            </Pressable>
          </View>
        ) : (
          row
        )}
      </SwipeRow>
    );
  };

  useOpenSheet(menu !== null, () => setMenu(null));
  return (
    <View style={[styles.root, { backgroundColor: theme.bg, paddingTop: insets.top + 8 }]}>
      <FloatingToolbar style={styles.header}>
        {embedded ? (
          <View style={styles.headerBtn} />
        ) : (
          <Pressable testID="close-chats" accessibilityRole="button" accessibilityLabel={t("chats.close")} onPress={onClose} hitSlop={8} style={styles.headerBtn}>
            <Icon name="x" size={20} color={theme.text2} />
          </Pressable>
        )}
        <Text style={[type.title, { color: theme.text }]}>{t("chats.title")}</Text>
        <View style={styles.headerBtn} />
      </FloatingToolbar>
      <BannerSpacer />
      <TextInput testID="chats-search" value={query} onChangeText={setQuery} placeholder={t("chats.search")} placeholderTextColor={theme.text3} style={[shape.field, styles.search, { backgroundColor: theme.well, borderColor: theme.border, color: theme.text }]} accessibilityLabel={t("chats.search")} />
      <View style={styles.actions}>
        {materialChrome ? null : (
          <Pressable testID="new-chat" accessibilityRole="button" onPress={onNewChat} style={[shape.control, styles.action, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
            <Icon name="plus" size={18} color={theme.text} />
            <Text numberOfLines={1} style={[type.body, type.strong, { color: theme.text }]}>{t("chats.new")}</Text>
          </Pressable>
        )}
      </View>
      <View style={styles.listArea}>
        {searchResults ? (
          <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
            {searchResults.length ? (
              searchResults.map(({ chat, snippets }) => (
                <Pressable key={chat.id} testID={`hit-${chat.id}`} accessibilityRole="button" onPress={() => onOpenChat(chat)} style={({ pressed }) => [styles.row, styles.hit, { borderColor: theme.border, backgroundColor: pressed ? theme.surface1 : "transparent" }]}>
                  <View style={styles.rowText}>
                    <Text numberOfLines={1} style={[type.body, { color: theme.text }]}>
                      {chat.title || t("newChat.title")}
                    </Text>
                    {snippets.map((s, i) => (
                      <Text key={i} numberOfLines={2} style={[type.caption, { color: theme.text2 }]}>
                        {s}
                      </Text>
                    ))}
                  </View>
                  <Text style={[type.mono, { color: theme.text3 }]}>{formatWhen(chat.updatedAt, i18n.language)}</Text>
                </Pressable>
              ))
            ) : (
              <Text style={[type.body, styles.emptyText, { color: theme.text3 }]}>{t("chats.noResults")}</Text>
            )}
          </ScrollView>
        ) : (
          <FlatList
            {...listClipping}
            data={visible}
            keyExtractor={(c) => c.id}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <View style={styles.emptyWrap}>
                <Text style={[type.body, styles.emptyText, { color: theme.text3 }]}>{t("chats.empty")}</Text>
                <Text style={[type.caption, styles.emptyText, { color: theme.text3 }]}>{t("chats.emptyHint", { device: deviceNoun() })}</Text>
              </View>
            }
            renderItem={({ item }) => renderRow(item)}
          />
        )}
        {materialChrome ? <Fab testID="new-chat" icon="plus" label={t("chats.new")} onPress={onNewChat} /> : null}
      </View>
      {pendingId ? (
        <View testID="undo-toast" style={[styles.toast, { backgroundColor: theme.surface2, borderColor: theme.border, bottom: insets.bottom + 72 }]}>
          <Text numberOfLines={1} style={[type.body, styles.toastText, { color: theme.text }]}>
            {t("chats.deletedOne")}
          </Text>
          <Pressable testID="undo-delete" accessibilityRole="button" onPress={undo} hitSlop={12}>
            <Text style={[type.body, type.strong, { color: theme.accent }]}>{t("chats.undo")}</Text>
          </Pressable>
        </View>
      ) : null}

      <AppModal visible={menu !== null} transparent animationType="fade" onRequestClose={() => setMenu(null)}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("chats.close")} style={[shape.fill, styles.backdrop]} onPress={() => setMenu(null)} />
        <View style={[styles.center, { paddingBottom: 24 + lift }]} pointerEvents="box-none">
          <View style={[shape.card, styles.card, panelStyle, { backgroundColor: panelColor(theme.surface1), borderColor: theme.border }]}>
            <GlassFill />
            {menu?.renaming ? (
              <>
                <TextInput testID="rename-input" autoFocus value={menu.title} onChangeText={(title) => setMenu({ ...menu, title })} onSubmitEditing={saveRename} style={[shape.field, { backgroundColor: theme.well, borderColor: theme.border, color: theme.text }]} />
                <View style={styles.renameActions}>
                  <Pressable accessibilityRole="button" onPress={() => setMenu(null)} style={shape.control}>
                    <Text style={[type.body, { color: theme.text2 }]}>{t("chats.cancel")}</Text>
                  </Pressable>
                  <Pressable testID="rename-save" accessibilityRole="button" onPress={saveRename} style={[shape.control, { backgroundColor: theme.ctaFill }]}>
                    <Text style={[type.body, type.strong, { color: theme.ctaText }]}>{t("chats.save")}</Text>
                  </Pressable>
                </View>
              </>
            ) : menu ? (
              <>
                <Text numberOfLines={1} style={[type.title, { color: theme.text }]}>
                  {menu.chat.title || t("newChat.title")}
                </Text>
                <SheetItem testID="menu-rename" label={t("chats.rename")} onPress={() => setMenu({ ...menu, renaming: true })} />
                <SheetItem testID="menu-delete" label={t("chats.delete")} danger onPress={() => requestDelete(menu.chat)} />
                <SheetItem label={t("chats.cancel")} onPress={() => setMenu(null)} />
              </>
            ) : null}
          </View>
        </View>
      </AppModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, minHeight: 44 },
  headerBtn: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  search: { marginHorizontal: 16, marginTop: 8 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  action: { flexGrow: 1, flexBasis: 150, minWidth: 0, borderWidth: 1, flexDirection: "row", gap: 8, paddingHorizontal: 12 },
  listArea: { flex: 1 },
  list: { paddingHorizontal: 16, paddingBottom: 96, flexGrow: 1 },
  emptyWrap: { paddingTop: 48, gap: 8 },
  emptyText: { textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  hit: { alignItems: "flex-start", paddingVertical: 10 },
  rowText: { flex: 1, gap: 2 },
  rowLine: { flexDirection: "row", alignItems: "stretch" },
  grow: { flex: 1, minWidth: 0 },
  more: { width: MIN_TOUCH, alignItems: "center", justifyContent: "center", borderBottomWidth: StyleSheet.hairlineWidth },
  toast: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, minHeight: 48, borderWidth: 1, borderRadius: radius.control },
  toastText: { flex: 1 },
  backdrop: { backgroundColor: "rgba(0,0,0,0.45)" },
  renameActions: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 4 },
  center: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", padding: 24 },
  card: { width: "100%", maxWidth: 360, gap: 4 },
});
