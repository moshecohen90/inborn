import type { ImperativeRouter } from "expo-router";
import { getRecordings } from "../recordings";

/** Where the chat lives: behind the recordings on a phone, the first screen everywhere else. */
export const chatPath = (): "/" | "/chat" => (getRecordings() ? "/chat" : "/");

/** The chat, with whatever was open over it gone: two mounted chats would both load the model. */
export function openChatRoute(router: ImperativeRouter): void {
  if (chatPath() === "/") {
    if (router.canGoBack()) router.dismissTo("/");
    return;
  }
  if (router.canDismiss()) router.dismissAll();
  router.push("/chat");
}
