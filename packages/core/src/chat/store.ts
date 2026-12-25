import { InMemoryChatRepository, isLibraryRepository, type ChatRepository, type LibraryRepository, type SearchOptions } from "./repository";
import type { Chat, ChatMessage, ChatPatch, MemoryFact, MessagePatch, NewChat, NewMessage, SearchHit } from "./types";

export const MEMORY_ENABLED_KEY = "memory.enabled";
export const MEMORY_PERSONA_KEY_PREFIX = "memory.persona.";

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

  search(query: string, options?: SearchOptions): Promise<SearchHit[]> {
    return this.persistent.search(query, options);
  }

  /** Facts the model may see for this chat: none when memory is off, persona-scoped otherwise. */
  async memoryFor(personaId?: string): Promise<MemoryFact[]> {
    if (!(await this.memoryEnabled())) return [];
    if (personaId && !(await this.memoryEnabledFor(personaId))) return [];
    const facts = await this.library.listMemory();
    return facts.filter((f) => f.enabled && (!f.personaId || f.personaId === personaId));
  }

  remember(chatId: string, content: string, personaId?: string): Promise<MemoryFact> {
    return this.library.addMemory({ content, sourceChatId: chatId, ...(personaId ? { personaId } : {}) });
  }

  async memoryEnabled(): Promise<boolean> {
    return (await this.library.getSetting(MEMORY_ENABLED_KEY)) !== "0";
  }

  setMemoryEnabled(on: boolean): Promise<void> {
    return this.library.setSetting(MEMORY_ENABLED_KEY, on ? "1" : "0");
  }

  async memoryEnabledFor(personaId: string): Promise<boolean> {
    return (await this.library.getSetting(MEMORY_PERSONA_KEY_PREFIX + personaId)) !== "0";
  }

  setMemoryEnabledFor(personaId: string, on: boolean): Promise<void> {
    return this.library.setSetting(MEMORY_PERSONA_KEY_PREFIX + personaId, on ? "1" : "0");
  }
}
