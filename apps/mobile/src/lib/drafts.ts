/** What is typed in a chat and not sent yet. */
export interface Draft {
  text: string;
  /** The sent message being rewritten, null for a new one. */
  editing: string | null;
}

const EMPTY: Draft = { text: "", editing: null };

/**
 * Unsent text by chat, and the key the files of a chat that does not exist yet are attached under. The chat screen is
 * rebuilt when the model changes or text is shared in, so neither can live in it. Memory only: a draft is never on disk.
 */
export class Drafts {
  private readonly byChat = new Map<string | null, Draft>();
  private attachKey: string | null = null;

  constructor(private readonly makeKey: () => string) {}

  read(chatId: string | null): Draft {
    return this.byChat.get(chatId) ?? EMPTY;
  }

  write(chatId: string | null, draft: Draft): void {
    if (draft.text || draft.editing) this.byChat.set(chatId, draft);
    else this.byChat.delete(chatId);
  }

  newChatKey(): string {
    this.attachKey ??= this.makeKey();
    return this.attachKey;
  }

  /** The new chat got its id: what is left in the composer is now that chat's. */
  created(chatId: string): void {
    this.write(chatId, this.read(null));
    this.byChat.delete(null);
    this.attachKey = null;
  }

  forget(chatIds: readonly string[]): void {
    for (const id of chatIds) this.byChat.delete(id);
  }

  /** Starts the new chat empty; returns the key whose files are to be detached. */
  forgetNew(): string | null {
    const key = this.attachKey;
    this.byChat.delete(null);
    this.attachKey = null;
    return key;
  }

  clear(): void {
    this.byChat.clear();
    this.attachKey = null;
  }
}

/** Text that arrives from elsewhere goes under what is already typed, never over it. */
export const addToDraft = (draft: string, text: string): string => (draft.trim() ? `${draft.trimEnd()}\n\n${text}` : text);

export const drafts = new Drafts(() => `ram:draft-${Date.now().toString(36)}`);
