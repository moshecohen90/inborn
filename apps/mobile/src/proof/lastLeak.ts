import type { Chat, ChatMessage } from "@inborn/core";

export interface Leak {
  at: number;
  sent: number;
}

interface Chats {
  listChats(): Promise<Chat[]>;
  listMessages(chatId: string): Promise<ChatMessage[]>;
}

/** The newest answer that something was sent during, by the count stored with it. */
export async function lastLeak(chats: Chats): Promise<Leak | null> {
  let last: Leak | null = null;
  for (const chat of await chats.listChats()) {
    for (const m of await chats.listMessages(chat.id)) {
      const sent = m.usage?.sentBytes ?? 0;
      if (sent > 0 && m.createdAt > (last?.at ?? 0)) last = { at: m.createdAt, sent };
    }
  }
  return last;
}
