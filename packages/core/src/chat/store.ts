import { InMemoryChatRepository, isLibraryRepository, type ChatRepository, type LibraryRepository } from "./repository";
import type { Chat, ChatMessage, ChatPatch, MessagePatch, NewChat, NewMessage, SearchHit } from "./types";

/** The chats and, beside them, the library (reports and settings), which stays in RAM where the chat storage has none. */
export class ChatStore implements ChatRepository {
  readonly library: LibraryRepository;

  constructor(
    private readonly persistent: ChatRepository,
    library?: LibraryRepository,
  ) {
    this.library = library ?? (isLibraryRepository(persistent) ? persistent : new InMemoryChatRepository());
  }

  async close(): Promise<void> {
    await this.persistent.close?.();
  }

  listChats(): Promise<Chat[]> {
    return this.persistent.listChats();
  }

  getChat(id: string): Promise<Chat | undefined> {
    return this.persistent.getChat(id);
  }

  createChat(input: NewChat): Promise<Chat> {
    return this.persistent.createChat(input);
  }

  renameChat(id: string, title: string): Promise<void> {
    return this.persistent.renameChat(id, title);
  }

  updateChat(id: string, patch: ChatPatch): Promise<void> {
    return this.persistent.updateChat(id, patch);
  }

  deleteChat(id: string): Promise<void> {
    return this.persistent.deleteChat(id);
  }

  deleteChats(ids: string[]): Promise<void> {
    return this.persistent.deleteChats(ids);
  }

  listMessages(chatId: string): Promise<ChatMessage[]> {
    return this.persistent.listMessages(chatId);
  }

  appendMessage(input: NewMessage): Promise<ChatMessage> {
    return this.persistent.appendMessage(input);
  }

  updateMessage(chatId: string, messageId: string, patch: MessagePatch): Promise<void> {
    return this.persistent.updateMessage(chatId, messageId, patch);
  }

  deleteMessagesFrom(chatId: string, messageId: string): Promise<number> {
    return this.persistent.deleteMessagesFrom(chatId, messageId);
  }

  search(query: string): Promise<SearchHit[]> {
    return this.persistent.search(query);
  }
}
