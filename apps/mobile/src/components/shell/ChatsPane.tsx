import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LanguageButton } from "../LanguageButton";
import { ProofDoor } from "../ProofDoor";
import { useAppServices } from "../../services/AppServices";
import { useTheme } from "../../services/theme";
import { Chats } from "../../screens/Chats";
import { useType } from "../../services/type";
import { openSidePanel } from "../../lib/sidePanel";
import { hasPanel } from "../../lib/layout";
import { useLayoutMode } from "../../lib/useLayout";

function Link({ testID, label, onPress }: { testID: string; label: string; onPress: () => void }) {
  const { theme } = useTheme();
  const type = useType();
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={styles.link}>
      <Text style={[type.bodySmall, type.strong, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

/** S20: the chats drawer plus its footer: Settings, the language and the count of what was sent, and Documents in the sidebar. The phone pushes it as a route; the wide shell keeps it in the sidebar (§8.9). */
export function ChatsPane({ embedded = false, onClose }: { embedded?: boolean; onClose: () => void }) {
  const s = useAppServices();
  const router = useRouter();
  const { t } = useTranslation();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const mode = useLayoutMode();
  /* In the sidebar the list stays put: opening a chat only changes what the column shows. */
  const after = embedded ? () => undefined : onClose;
  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      <View style={styles.list}>
        <Chats
          store={s.store}
          embedded={embedded}
          activeChatId={s.active.id}
          onClose={onClose}
          onOpenChat={(chat) => {
            s.openChat(chat);
            after();
          }}
          onNewChat={() => {
            s.newChat();
            after();
          }}
          onDeleted={(id) => s.chatsDeleted([id])}
          autoDeleteDays={s.prefs.autoDeleteDays}
          version={s.chatsVersion}
        />
      </View>
      <View testID="drawer-footer" style={[styles.footer, { borderTopColor: theme.border, backgroundColor: theme.bg, paddingBottom: insets.bottom + 8 }]}>
        {embedded ? (
          <View style={styles.links}>
            <Link testID="drawer-documents" label={t("documents.title")} onPress={() => (hasPanel(mode) ? openSidePanel({ kind: "documents" }) : router.push("/documents"))} />
          </View>
        ) : null}
        <View style={styles.links}>
          <Link testID="drawer-settings" label={t("settings.title")} onPress={() => router.push("/settings")} />
        </View>
        <View style={styles.language}>
          <LanguageButton />
        </View>
        <View style={styles.door}>
          <ProofDoor small testID="drawer-proof" reading={s.reading} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  list: { flex: 1 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingTop: 8, gap: 4 },
  links: { flexDirection: "row", alignItems: "center", gap: 24 },
  /* The globe starts where the words above it start. */
  language: { flexDirection: "row", marginLeft: -10 },
  door: { marginHorizontal: -16 },
  link: { minHeight: 44, justifyContent: "center" },
});
