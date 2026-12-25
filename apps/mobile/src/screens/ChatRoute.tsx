import { useRouter } from "expo-router";
import { useAppServices } from "../services/AppServices";
import { hasPanel, isWide } from "../lib/layout";
import { useLayoutMode } from "../lib/useLayout";
import { emitShortcut } from "../lib/shortcuts";
import { openSidePanel } from "../lib/sidePanel";
import { Chat } from "./Chat";
import { resetEngine } from "../engine";
import { getVault } from "../vault/store";
import { openPaywall } from "../licence";

/** The open chat, wired to the app: the first screen on the web and the desktop, one tap from Home on a phone. */
export function ChatRoute({ onHome }: { onHome?: () => void }) {
  const s = useAppServices();
  const router = useRouter();
  const mode = useLayoutMode();
  return (
    <Chat
      key={s.active.key}
      store={s.store}
      chatId={s.active.id}
      seed={s.active.seed}
      onSeedConsumed={s.seedConsumed}
      sealState={s.sealState}
      sealProgress={s.delivery && (s.delivery.status === "delivering" || s.delivery.status === "verifying") ? s.delivery.progress : undefined}
      onHome={onHome}
      /* §8.9: the wide shell keeps the chats in the sidebar, so the chats door is the command palette instead. */
      onOpenChats={() => (isWide(mode) ? emitShortcut("palette") : router.push("/chats"))}
      onChatCreated={s.chatCreated}
      onNewChat={s.newChat}
      onOpenDocuments={() => (hasPanel(mode) ? openSidePanel({ kind: "documents" }) : router.push("/documents"))}
      onOpenPaywall={openPaywall}
      onOpenVault={(focus) => router.push(focus ? { pathname: "/vault", params: { focus } } : "/vault")}
      onSwitchModel={(id) => {
        getVault().setDefault(id);
        void resetEngine().then(() => {
          s.modelChanged();
          s.reloadChat();
        });
      }}
    />
  );
}
